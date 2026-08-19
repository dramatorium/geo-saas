/**
 * Doğrulama ORKESTRASYONU: profili + site olgularını toplar, saf doğrulayıcıyı
 * çalıştırır, sonucu revision"a yazar.
 *
 * Bu dosya bilerek ince: karar veren mantık services/brand/validator.js içinde
 * SAF ve ağsız duruyor (testleri ağ istemiyor). Burada yalnız veri toplama,
 * sınırlı otomatik düzeltme turu ve kalıcılaştırma var.
 *
 * ⚠️ DOĞRULAMA HER ONAY ÖNCESİ YENİDEN KOŞAR. "Bir zamanlar PASSED"di" bugün
 *    yeterli değil: Marka Profili arada değişmiş olabilir (telefon güncellendi,
 *    yeni yasaklı ifade eklendi). Eski damgaya güvenmek, güncellenmiş profile
 *    aykırı içeriği yayınlamak demekti.
 */

import { normalizeSeo, seoContentHash } from './seoShape.js';
import prisma from '../db/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { getBrandProfile } from '../brand/brandProfile.js';
import { applyDeterministicFixes } from '../brand/autoFix.js';
import { extractEmails, extractPhones } from '../brand/factExtractors.js';
import { validateDraft } from '../brand/validator.js';
import { getRevision, recordValidation } from './revisionService.js';

/** Çelişki denetimi için taranacak en fazla kardeş sayfa. */
const MAX_SIBLING_FACTS = 40;

/**
 * Sitenin DİĞER sayfalarındaki canlı olguları toplar.
 *
 * ⚠️ Kaynak CANLI yapılandırma (SeoConfiguration), taslaklar değil. Henüz
 *    yayınlanmamış bir taslakla çelişmek gerçek bir çelişki değildir; kullanıcı
 *    zaten ikisini de gözden geçirecek.
 */
export async function collectSiteFacts(tenantId, { excludeDocumentId = null } = {}) {
  /* ⚠️⚠️ `orderBy` ŞART (08-17 hata düzeltmesi). `take: MAX_SIBLING_FACTS`
     var ama sıralama yoktu: 40'tan fazla sayfası olan tenant'ta HANGİ kardeş
     sayfaların denetleneceği turdan tura değişebiliyordu. `validationState.js`
     "validator SAF: aynı taslak + aynı profil → aynı issue listesi" diye söz
     veriyor; sıralamasız bir `take` o sözü sessizce bozuyordu. Bulgular WARNING
     seviyesinde olduğu için kapıyı çevirmiyordu, ama "aynı girdi aynı çıktı"
     iddiası tam tutmuyordu ve bu, hata ayıklamayı imkânsızlaştıran türden bir
     belirsizlik. */
  const configs = await prisma.seoConfiguration.findMany({
    where: { tenantId },
    orderBy: { documentId: 'asc' },
    take: MAX_SIBLING_FACTS,
  });
  if (!configs.length) return [];

  // ⚠️ Adres DOKÜMANDAN okunuyor, SeoConfiguration.canonicalUrl'den DEĞİL: o
  //    alan sayfanın kendi kanonik ETİKETİ ve çoğu sayfada boş. Boş bırakılsaydı
  //    kullanıcı "başka bir sayfayla çelişiyor" uyarısını görür ama HANGİ sayfa
  //    olduğunu öğrenemezdi, yani uyarı işe yaramazdı.
  const documents = await prisma.contentDocument.findMany({ where: { tenantId } });
  const urlById = new Map(documents.map((doc) => [doc.id, doc.canonicalUrl]));

  const facts = [];
  for (const config of configs) {
    if (excludeDocumentId && config.documentId === excludeDocumentId) continue;
    const text = [config.title, config.metaDescription, config.llmsTxt]
      .filter((v) => typeof v === 'string' && v.trim())
      .join('\n');
    if (!text) continue;

    const phones = extractPhones(text).map((p) => p.raw);
    const emails = extractEmails(text).map((e) => e.raw);
    if (!phones.length && !emails.length) continue;

    facts.push({
      canonicalUrl: urlById.get(config.documentId) || config.canonicalUrl || null,
      phones,
      emails,
    });
  }
  return facts;
}

/**
 * Bir revision"ı doğrular ve sonucu YAZAR.
 *
 * @param {object} p
 * @param {boolean} [p.applyFixes=true]  Deterministik düzeltmeleri uygula.
 * @returns {Promise<{revision:object, validation:object, fixesApplied:Array}>}
 */
export async function validateRevision({ tenantId, revisionId, applyFixes = true } = {}) {
  const revision = await getRevision(tenantId, revisionId);
  const [profile, siteFacts] = await Promise.all([
    getBrandProfile(tenantId),
    collectSiteFacts(tenantId, { excludeDocumentId: revision.documentId }),
  ]);

  const claims = revision.claims && typeof revision.claims === 'object' ? revision.claims : null;

  let validation = validateDraft({
    profile,
    seo: revision.seo,
    bodyHtml: revision.bodyHtml,
    origin: revision.origin,
    claims,
    siteFacts,
  });

  let fixesApplied = [];

  let duzeltilmisIcerik = null;

  // Deterministik düzeltme turu: anlamı değiştirmeyen dönüşümler.
  // ⚠️ TEK TUR. Düzeltmeler sabit noktaya yakınsıyor (temizlenmiş HTML yeniden
  //    temizlenince değişmez), yani ikinci tur yeni bilgi getirmez. Döngüye
  //    çevirmek yalnız gizli bir sonsuz döngü riski eklerdi.
  if (applyFixes && !validation.passed) {
    const fix = applyDeterministicFixes({
      profile,
      seo: revision.seo,
      bodyHtml: revision.bodyHtml,
      issues: validation.issues,
    });
    /* ⚠️⚠️ GÖVDEYİ BOŞALTAN "DÜZELTME" KABUL EDİLMİYOR (08-19). `autoFix`
       HTML_UNSAFE_CONTENT bulgusunda temizlenmiş gövdeyi benimsiyor; gövdenin
       TAMAMI güvensizse temizlenmiş hâl boş dize oluyor ve ikinci doğrulama
       "boş gövde" gördüğü için hiçbir bulgu üretmeden PASSED yazıyordu. Yani
       saldırı yükü içeren bir taslak, içeriği yok edilerek ONAYLANMIŞ oluyordu.
       Düzeltme reddedilince ilk turun bulguları (HTML_UNSAFE_CONTENT +
       HTML_EMPTY_AFTER_SANITIZE) duruyor ve içerik insana düşüyor. */
    const govdeBosaldi = typeof revision.bodyHtml === 'string'
      && revision.bodyHtml.trim() !== ''
      && typeof fix.bodyHtml === 'string'
      && fix.bodyHtml.trim() === '';
    if (fix.changed && !govdeBosaldi) {
      fixesApplied = fix.applied;
      validation = validateDraft({
        profile,
        seo: fix.seo,
        bodyHtml: fix.bodyHtml,
        origin: revision.origin,
        claims,
        siteFacts,
      });
      /* ⚠️⚠️ DÜZELTİLMİŞ HÂL KAYDEDİLİYOR (08-17). Bunu yazmadan doğrulamak,
         "doğrulanan içerik" ile "saklanan/teslim edilen içerik" arasında sessiz
         bir ayrışma üretiyordu: damga PASSED, gövde ham. `normalizeSeo` +
         `seoContentHash` ile geçiyoruz ki kaydedilen şekil `createRevision`
         ile aynı olsun ve hash gövdeyi tarif etmeye devam etsin. */
      const duzeltilmisSeo = normalizeSeo(fix.seo);
      duzeltilmisIcerik = {
        seo: duzeltilmisSeo,
        bodyHtml: fix.bodyHtml,
        contentHash: seoContentHash(duzeltilmisSeo, fix.bodyHtml),
      };
    }
  }

  /* ⚠️⚠️ DOĞRULAMA GEÇSE DE TEMİZLENMİŞ GÖVDE KALICILAŞTIRILIYOR (08-19).
     Yukarıdaki düzeltme turu yalnız `!validation.passed` iken koşuyor. Yani
     doğrulama GEÇEN bir taslakta `fixedContent` null kalıyor, `revisionService`
     HAM `bodyHtml`i saklıyor ve `manualConnector` onu bayt bayt dışa aktarıyor:
     doğrulanan nesne (temizlenmiş) ile teslim edilen nesne (ham) AYRI şeyler
     oluyordu. İzin listesi de böylece dekoratif kalıyordu, çünkü canlıya giden
     gövde hiç süzülmemiş oluyordu.
     ⚠️ ÖLÇÜLDÜ: `sanitizeHtml` SABİT NOKTA (temizlenmiş gövdeyi yeniden
        temizlemek aynı diziyi veriyor, 13 girdide sınandı), yani her doğrulama
        turunda gövde ve `contentHash` yeniden değişip durmuyor.
     ⚠️ BEDELİ (bilerek kabul edildi): temizleyici yalnız güvenlik değil
        POLİTİKA da uyguluyor. `class`/`id` gibi izin listesinde olmayan
        öznitelikler düşüyor, izinsiz elementler açılıyor, `h1` `h2`ye iniyor ve
        artık bu hâl KAYDA giriyor. Elle yapıştırılmış bir gövdenin düzen
        sınıfları saklanan sürümde kaybolur. Alternatifi, doğrulanmamış
        işaretlemeyi müşterinin sitesine göndermekti.
     ⚠️ Yer tutucular BİLEREK çözülmüyor: `[TELEFON]` taslakta jeton olarak
        kalmalı, gerçek değer yayın anında konur (kilit kuralının kendisi).
     ⚠️ DÜZELTME TURUNDAN SONRA DA ÇALIŞIYOR (yalnız `!duzeltilmisIcerik`
        koşuluna bağlansaydı bir kaçak kalırdı): `autoFix` gövdeyi yalnız
        HTML_UNSAFE_CONTENT bulgusunda temizliyor. Tur sırf kilitli telefon
        değişimi için koştuysa `fix.bodyHtml` HAM kalıyor ve aynı ayrışma o
        yolda sürerdi.
     ⚠️ Gövde değiştiyse `fixesApplied`e de yazılıyor: kullanıcı işaretlemesinin
        neden değiştiğini görmeli, sessiz düzeltme bu depoda ayrı bir hata
        sınıfı. */
  if (applyFixes && typeof validation.safeHtml === 'string' && validation.safeHtml.trim()) {
    const mevcutGovde = duzeltilmisIcerik
      ? (typeof duzeltilmisIcerik.bodyHtml === 'string' ? duzeltilmisIcerik.bodyHtml : '')
      : (typeof revision.bodyHtml === 'string' ? revision.bodyHtml : '');
    if (validation.safeHtml !== mevcutGovde) {
      // ⚠️ `seo` yamaya YALNIZ düzeltme turu koştuysa giriyor; bu blokta değişen
      //    tek şey gövde. `seoContentHash` zaten `normalizeSeo`dan geçiriyor.
      const seoKaynagi = duzeltilmisIcerik?.seo ?? revision.seo;
      duzeltilmisIcerik = {
        ...(duzeltilmisIcerik || {}),
        bodyHtml: validation.safeHtml,
        contentHash: seoContentHash(seoKaynagi, validation.safeHtml),
      };
      fixesApplied = [
        ...fixesApplied,
        { code: 'HTML_SANITIZED', detail: 'İzin listesi dışı işaretleme temizlendi; kayda temizlenmiş gövde yazıldı.' },
      ];
    }
  }

  const report = {
    issues: validation.issues,
    blockingCount: validation.blockingCount,
    validatorVersion: validation.validatorVersion,
    checkedAt: validation.checkedAt,
    fixesApplied,
  };

  const updated = await recordValidation({
    tenantId,
    revisionId,
    passed: validation.passed,
    report,
    fixedContent: duzeltilmisIcerik,
  });

  return { revision: updated, validation, fixesApplied };
}

/**
 * Onay öncesi zorunlu tazelik kontrolü.
 *
 * ⚠️ Doğrulama, revision"ın SON hâli üzerinde ve GÜNCEL profille koşmuş olmalı.
 *    Profil doğrulamadan SONRA değiştiyse damga bayattır ve yeniden koşulur.
 */
export async function ensureFreshValidation({ tenantId, revisionId } = {}) {
  const revision = await getRevision(tenantId, revisionId);
  if (!revision.validatedAt) {
    return validateRevision({ tenantId, revisionId });
  }

  const profile = await getBrandProfile(tenantId);
  const profileChangedAt = profile?.updatedAt ? new Date(profile.updatedAt).getTime() : 0;
  const validatedAt = new Date(revision.validatedAt).getTime();

  if (profileChangedAt > validatedAt) {
    return validateRevision({ tenantId, revisionId });
  }
  return { revision, validation: null, fixesApplied: [] };
}

/** Panelin "bu içerik neden yayınlanamıyor" listesi. */
export function blockingIssues(revision) {
  const issues = Array.isArray(revision?.validationReport?.issues) ? revision.validationReport.issues : [];
  return issues.filter((i) => i.severity === 'error');
}

export default {
  collectSiteFacts,
  validateRevision,
  ensureFreshValidation,
  blockingIssues,
};
