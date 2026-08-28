/**
 * WORDPRESS CONNECTOR v2 — ilk execution adapter"ı.
 *
 * ⚠️⚠️ WORDPRESS BİR CONNECTOR"DUR, ÜRÜNÜN KENDİSİ DEĞİL. Bu dosyadaki hiçbir
 *    kavram merkezî modele sızmaz: `wpPostId` burada `externalDocumentId`
 *    olarak taşınır, WordPress"e özgü her şey `connectorMetadata` içinde kalır.
 *
 * ⚠️⚠️ YAZI GÖVDESİ WP"DE KALIR. `wp_posts` içeriğini merkezî veritabanında
 *    ÇOĞALTMIYORUZ. Okami"nin sakladığı şey ÖNERİ (revision) ve ONAYLANMIŞ
 *    ALANLAR; canlı gövdenin sahibi WordPress"tir. Çoğaltmak iki kaynağı
 *    ayrıştırmak zorunda bırakır ve er ya da geç biri diğerini ezer.
 *
 * ⚠️⚠️ CANLI SEO ALANLARI `_okami_` ÖNEKLİ POST META"DA. Diğer eklentilerin
 *    alanlarına DOKUNULMUYOR, silinmiyor, okunmuyor bile (çakışma tespiti
 *    hariç, o da yalnız "hangi eklenti aktif" seviyesinde).
 *
 * ⚠️ SIR: application password AES-256-GCM ile şifreli duruyor
 *    (services/crypto/secretBox.js) ve yalnız çağrı anında çözülüyor. Hiçbir
 *    hata mesajına, loga ya da makbuza yazılmıyor.
 */

import axios from 'axios';

import prisma from '../db/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { decryptSecret } from '../crypto/secretBox.js';
import logger from '../logger.js';
import { extractLinks } from '../seo/technicalCrawl.js';
import { assertPublicHttpUrl, assertRedirectAllowed, safeHttpAgents, FETCH_LIMITS } from '../ssrfGuard.js';
import { normalizeSeo } from '../studio/seoShape.js';
import { FAILURE_REASONS } from './contract.js';

export const CONNECTOR_VERSION = '2.0.0';

const REST_TIMEOUT_MS = 15_000;
const USER_AGENT = 'OkamiConnector/2.0';
const MAX_DISCOVER_PER_TYPE = 100;

/* ⚠️⚠️ İÇ BAĞLANTI KEŞFİ (08-28). `connectorMetadata.internalLinks` alanını
   ÜRETİMDE HİÇBİR ŞEY YAZMIYORDU; yalnız testler dolduruyordu. Sonucu site
   grafiği ödüyordu: her müşteride, her koşuda edges=0 çıkıyor ve bütün sayfalar
   "yetim" + "çıkışsız" ilan ediliyordu (ölçüldü: 6 sayfa, edges=0, orphan 5,
   deadEnd 6). Yani para ödeyen müşteriye kendi sitesi hakkında uydurma bir
   teşhis gösterilip olmayan bir iş yaptırılıyordu.
   ⚠️ AYRIŞTIRICI TEKRAR YAZILMADI: `services/seo/technicalCrawl.js`
      `extractLinks` zaten bu işi yapıyor (aynı host = iç, tekilleştirilmiş,
      `mailto:`/`tel:`/`#` atlanıyor). İkinci bir ayrıştırıcı iki farklı "iç
      bağlantı" tanımı üretirdi. */

/** Doküman başına saklanacak en fazla iç bağlantı (connectorMetadata şişmesin). */
export const MAX_INTERNAL_LINKS_PER_DOCUMENT = 200;

/* ⚠️ Bağlantı turu BEST-EFFORT ve AYRI istek: keşif isteğine `content` eklemek
   yanıtı 100 yazıda megabaytlara çıkarır ve `JSON_API` tavanına takılıp
   keşfin TAMAMINI düşürürdü. Bu tur patlarsa keşif ayakta kalır, yalnız
   bağlantı verisi gelmez (ve site grafiği o zaman bulgu üretmez). */
const LINK_DISCOVERY_TIMEOUT_MS = 8_000;

/**
 * Diğer SEO eklentilerinin KAMUYA AÇIK wordpress.org dizin slug"ları.
 *
 * ⚠️ Bunlar herkese açık kayıt bilgisidir (eklenti dizini adresleri); hiçbir
 *    ürünün iç sabiti, özel tanımlayıcısı ya da veri modeli DEĞİL. Yalnız
 *    "başka bir SEO katmanı aktif mi" sorusunu yanıtlamak için kullanılıyor.
 * ⚠️ TESPİT EDİYORUZ, MÜDAHALE ETMİYORUZ: başka eklentinin verisi silinmez,
 *    ayarı değiştirilmez. Yaptığımız tek şey KENDİ çıktımızı durdurup durumu
 *    kullanıcıya bildirmek.
 */
export const KNOWN_SEO_PLUGIN_SLUGS = Object.freeze([
  'wordpress-seo',
  'seo-by-rank-math',
  'all-in-one-seo-pack',
  'wp-seopress',
  'autodescription',
  'squirrly-seo',
  'slim-seo',
]);

function restUrl(siteUrl, path) {
  return `${siteUrl.replace(/\/+$/, '')}/wp-json/${path.replace(/^\/+/, '')}`;
}

function authHeader(username, applicationPassword) {
  const token = Buffer.from(`${username}:${applicationPassword}`, 'utf8').toString('base64');
  return `Basic ${token}`;
}

/**
 * SSRF"e karşı sertleştirilmiş istek (mevcut katmanın aynısı).
 *
 * ⚠️ `maxBytes` ve `timeoutMs` VARSAYILANLARI DEĞİŞMEDİ: yalnız gövde taşıyan
 *    (içerik) turu daha yüksek tavan ve daha kısa süreyle çağırabilsin diye
 *    parametreleştirildi. Sınırsız çağrı YOK, her yol bir tavanla gidiyor.
 */
async function safeRequest(method, rawUrl, { body, headers = {}, maxBytes = FETCH_LIMITS.JSON_API, timeoutMs = REST_TIMEOUT_MS } = {}) {
  const url = await assertPublicHttpUrl(rawUrl);
  const { httpAgent, httpsAgent } = safeHttpAgents();
  return axios({
    method,
    url,
    ...(body !== undefined ? { data: body } : {}),
    timeout: timeoutMs,
    /* ⚠️⚠️ YANIT BOYUTU TAVANI (08-17 hata düzeltmesi). axios varsayılanı
       `maxContentLength: -1`, yani SINIRSIZ. Tenant `wpConnection.siteUrl`ünü
       kendi sunucusuna ayarlayıp bitmeyen bir gövde akıtırsa (chunked) 15
       saniyelik pencerede gigabaytlarca veri Node belleğine iner ve süreç OOM
       olur; `discoverDocuments` iki istek attığı için etki katlanır.
       Bu, `services/ssrfGuard.js` içinde uzun uzun belgelenmiş ve düzeltilmiş
       hatanın AYNISI: `safeRequest`, `safeGet`i kullanmayan YENİ bir fetch yolu
       açtığı için o düzeltmenin dışında kalmıştı. */
    maxContentLength: maxBytes,
    maxBodyLength: maxBytes,
    /* ⚠️⚠️ YÖNLENDİRME KAPALI (08-17). `assertRedirectAllowed` yalnız protokolü
       ve özel ağ biçimini denetliyor, ORİJİN HOST'a eşitlik aramıyordu.
       `follow-redirects` çapraz host yönlendirmede yalnız Authorization, Cookie
       ve Proxy-Authorization başlıklarını düşürüyor; `x-okami-signature`,
       `x-okami-nonce`, `x-okami-hash` ve POST gövdesindeki TAM MANİFEST
       iletiliyordu. Yani ele geçirilmiş (ya da yönlendirmeye ayarlanmış) bir
       site, geçerli HMAC imzası + tenant'ın tüm içerik manifestini üçüncü bir
       host'a taşıtabiliyordu.
       WordPress REST ucunun yönlendirme yapması için meşru bir sebep yok. */
    maxRedirects: 0,
    httpAgent,
    httpsAgent,
    beforeRedirect: (options) => assertRedirectAllowed(options),
    validateStatus: () => true,
    headers: { 'User-Agent': USER_AGENT, 'Content-Type': 'application/json', ...headers },
  });
}

/** Bağlantıyı çözer; sır yalnız burada bellekte. */
async function resolveConnection(tenantId) {
  const connection = await prisma.wpConnection.findUnique({ where: { tenantId } });
  if (!connection) return null;
  let password;
  try {
    password = decryptSecret(connection.appPasswordEnc);
  } catch {
    // ⚠️ Çözülemeyen sır bir YAPILANDIRMA hatasıdır; sebebi dışarı verilmez.
    return null;
  }
  return { connection, password };
}

/** WP yanıtından kullanıcıya gösterilebilir kısa hata. */
function wpError(response) {
  const message = response?.data?.message;
  return typeof message === 'string' ? message.slice(0, 300) : `HTTP ${response?.status || 0}`;
}

/**
 * Bir HTML gövdesinden İÇ bağlantıları çıkarır.
 *
 * @param {string} html Yazı gövdesi (rendered ya da raw).
 * @param {string} baseUrl Yazının kendi adresi; göreli adresler buna göre çözülür.
 */
export function icBaglantilariCikar(html, baseUrl) {
  if (!html || !baseUrl) return [];
  try {
    // ⚠️ TEK AYRIŞTIRICI: `technicalCrawl.extractLinks`. "İç bağlantı" tanımı
    //    ürünün tamamında aynı olmalı; ikinci bir uygulama zamanla ayrışır.
    const { internal } = extractLinks(html, baseUrl);
    return internal.slice(0, MAX_INTERNAL_LINKS_PER_DOCUMENT);
  } catch (err) {
    // Bozuk gövde keşfi düşürmez; bağlantı verisi gelmez, o kadar.
    logger.warn('[wp-connector] iç bağlantı ayrıştırılamadı', { message: err?.message });
    return [];
  }
}

/**
 * Bir yazı tipi için `externalDocumentId -> iç bağlantılar` haritası.
 *
 * ⚠️ ASLA FIRLATMAZ ve keşfi bloke etmez: hata hâlinde boş harita döner.
 *    Boş harita "bağlantı yok" DEĞİL "bakamadık" demek; site grafiği tarafında
 *    `linkDataAvailable` bayrağı bu ikisini ayırıyor ve veri yokken bulgu
 *    üretilmiyor.
 * ⚠️ SAĞLAYICI HATASI YUTULMUYOR: WordPress'in kendi durum kodu ve mesajı
 *    loglanıyor, yoksa "grafik neden boş" sorusu yanlış katmanda aranır.
 */
async function icBaglantiHaritasi({ connection, password, postType, requestFn }) {
  const harita = new Map();
  try {
    const response = await requestFn(
      'GET',
      restUrl(connection.siteUrl, `wp/v2/${postType}?per_page=${MAX_DISCOVER_PER_TYPE}&status=publish&_fields=id,link,content`),
      {
        headers: { Authorization: authHeader(connection.username, password) },
        // Gövde taşıyor: JSON_API tavanı (256 KB) 100 yazıya yetmez.
        maxBytes: FETCH_LIMITS.PAGE_HTML,
        timeoutMs: LINK_DISCOVERY_TIMEOUT_MS,
      }
    );
    if (response.status !== 200 || !Array.isArray(response.data)) {
      logger.warn('[wp-connector] iç bağlantı turu reddedildi', {
        postType,
        status: response?.status || 0,
        detail: wpError(response),
      });
      return harita;
    }
    for (const item of response.data) {
      if (!item?.link || item?.id === undefined) continue;
      const html = item?.content?.rendered ?? item?.content?.raw ?? '';
      harita.set(String(item.id), icBaglantilariCikar(html, item.link));
    }
  } catch (err) {
    logger.warn('[wp-connector] iç bağlantı turu başarısız', { postType, message: err?.message });
  }
  return harita;
}

export const wordpressConnector = {
  connectorType: 'WORDPRESS',
  version: CONNECTOR_VERSION,
  capabilities: {
    discoverDocuments: true,
    fetchDocument: true,
    preview: true,
    deliver: true,
    rollback: true,
    verify: true,
    healthCheck: true,
  },

  /**
   * Sitedeki yazı ve sayfaları listeler.
   * Merkezî modele WordPress terimi TAŞIMAZ: her kayıt `canonicalUrl` +
   * `externalDocumentId` + `connectorMetadata` olarak döner.
   */
  async discoverDocuments({ tenantId, requestFn = safeRequest }) {
    const resolved = await resolveConnection(tenantId);
    if (!resolved) return { ok: false, reason: FAILURE_REASONS.NOT_CONNECTED, documents: [] };
    const { connection, password } = resolved;

    const documents = [];
    for (const postType of ['posts', 'pages']) {
      const response = await requestFn(
        'GET',
        restUrl(connection.siteUrl, `wp/v2/${postType}?per_page=${MAX_DISCOVER_PER_TYPE}&status=publish&_fields=id,link,title,type,modified`),
        { headers: { Authorization: authHeader(connection.username, password) } }
      );
      if (response.status !== 200 || !Array.isArray(response.data)) continue;

      /* ⚠️⚠️ İÇ BAĞLANTILAR AYRI VE BEST-EFFORT BİR TURDA (08-28). Bu tur
         olmadan `connectorMetadata.internalLinks` üretimde HİÇ yazılmıyordu ve
         site grafiği her sayfayı "yetim" ilan ediyordu. Keşif isteğine
         `content` eklemek daha ucuz görünüyor ama yanıtı megabaytlara çıkarıp
         `JSON_API` tavanına takıyor ve keşfin TAMAMINI düşürüyordu; bu yüzden
         ayrı istek, daha yüksek tavan, daha kısa süre.
         ⚠️ Tur başarısızsa `internalLinks` HİÇ yazılmıyor (boş dizi de değil):
            "bağlantı yok" ile "bakamadık" farklı cümleler.
         ⚠️ Bilinen sınır: `upsertDocument` `connectorMetadata`yı BÜTÜN olarak
            değiştiriyor, yani başarısız bir tur önceki koşudan kalan bağlantı
            verisini siler. Sonraki başarılı tur geri yazar; aradaki koşularda
            grafik bulgu üretmez (yanlış bulgu üretmektense üretmemek). */
      const baglantilar = await icBaglantiHaritasi({ connection, password, postType, requestFn });

      for (const item of response.data) {
        if (!item?.link) continue;
        const icBaglantilar = baglantilar.get(String(item.id));
        documents.push({
          canonicalUrl: item.link,
          title: typeof item?.title?.rendered === 'string' ? item.title.rendered : null,
          sourceType: 'CONNECTOR',
          connectorType: 'WORDPRESS',
          // ⚠️ WordPress kimliği STRING olarak, nullable bir adapter alanında.
          externalDocumentId: String(item.id),
          externalSiteId: connection.siteUrl,
          connectorMetadata: {
            postType: item.type || postType,
            modified: item.modified || null,
            ...(icBaglantilar ? { internalLinks: icBaglantilar } : {}),
          },
        });
      }
    }

    return { ok: true, documents };
  },

  async fetchDocument({ tenantId, document, requestFn = safeRequest }) {
    const resolved = await resolveConnection(tenantId);
    if (!resolved) return { ok: false, reason: FAILURE_REASONS.NOT_CONNECTED };
    if (!document?.externalDocumentId) return { ok: false, reason: FAILURE_REASONS.TARGET_NOT_FOUND };

    const { connection, password } = resolved;
    const postType = document?.connectorMetadata?.postType === 'page' ? 'pages' : 'posts';
    const response = await requestFn(
      'GET',
      restUrl(connection.siteUrl, `wp/v2/${postType}/${encodeURIComponent(document.externalDocumentId)}?context=edit`),
      { headers: { Authorization: authHeader(connection.username, password) } }
    );
    if (response.status !== 200) return { ok: false, reason: FAILURE_REASONS.TARGET_NOT_FOUND, detail: wpError(response) };

    const bodyHtml = response.data?.content?.raw ?? response.data?.content?.rendered ?? null;
    const link = response.data?.link ?? document.canonicalUrl ?? null;

    return {
      ok: true,
      document: {
        externalDocumentId: String(response.data?.id ?? document.externalDocumentId),
        title: response.data?.title?.raw ?? response.data?.title?.rendered ?? null,
        bodyHtml: response.data?.content?.raw ?? null,
        status: response.data?.status ?? null,
        link,
        /* ⚠️ Gövde ZATEN elde: iç bağlantıları burada çıkarmak ek istek
           GEREKTİRMİYOR. Bu yol bugün hiçbir üretim çağrısı taşımıyor
           (`fetchDocument` çağıran yok), yani asıl düzeltme `discoverDocuments`
           turunda; buradaki alan sözleşmeyi tek şekilde tutuyor ki ilk çağıran
           bağlandığında ikinci bir yol yazılmasın. */
        connectorMetadata: { internalLinks: icBaglantilariCikar(bodyHtml, link) },
      },
    };
  },

  /* ⚠️ `revision` BURAYA MANİFESTTEN GİYDİRİLMİŞ GELİYOR (`deliveryService`
     `manifestliRevision`). Ham revision"da `[TELEFON]` gibi yer tutucular
     duruyor olabilir; connector"ın kendi başına çözmesi gerekmiyor ve
     ÇÖZMEMELİ (marka profilini okumak bu katmanın işi değil). */
  async preview({ revision }) {
    return { ok: true, artifacts: { meta: buildOkamiMeta(revision) } };
  },

  /**
   * Onaylanmış revision"ı `_okami_` önekli post meta olarak yazar.
   *
   * ⚠️ YAZI GÖVDESİNE DOKUNULMUYOR (bodyHtml gönderilse bile): gövde
   *    değişikliği ayrı ve daha tehlikeli bir işlemdir, kullanıcı bunu
   *    WordPress editöründe görerek onaylamalı. Bu connector SEO ALANLARINI
   *    dağıtır.
   * ⚠️ MAKBUZ EKLENTİDEN GELİR. Okami burada kendi makbuzunu ÜRETMEZ; üretseydi
   *    "gönderdim" ile "uygulandı" aynı şey sayılırdı. Eklenti kaydı yazdıktan
   *    sonra imzalı makbuzu döndürür.
   * ⚠️⚠️ GÖVDEDEKİ `seo` BLOĞU EKLENTİNİN GERÇEKTEN YAZDIĞI ŞEY. `okami_rest_apply`
   *    yalnız bu üst düzey bloğu post meta"ya yazıyor, `manifest.seo`ya hiç
   *    bakmıyor. Bu yüzden buraya çözülmemiş bir revision gelirse müşterinin
   *    CANLI sayfasında `[TELEFON]` yazar; çözüm `deliveryService`de, tek yerde.
   */
  async deliver({ tenantId, document, revision, manifestHash, envelope, requestFn = safeRequest }) {
    const resolved = await resolveConnection(tenantId);
    if (!resolved) return { ok: false, reason: FAILURE_REASONS.NOT_CONNECTED };
    if (!document?.externalDocumentId) return { ok: false, reason: FAILURE_REASONS.TARGET_NOT_FOUND };

    const { connection, password } = resolved;
    const response = await requestFn(
      'POST',
      restUrl(connection.siteUrl, 'okami/v1/apply'),
      {
        body: {
          postId: Number(document.externalDocumentId),
          /* ⚠️⚠️ BU ÜÇÜ ÜST DÜZEYDE OLMAK ZORUNDA (08-17 hata düzeltmesi).
             İmzanın kanonik dizesi (`manifest.js` `canonicalString`) tenantId +
             documentId + revisionId içeriyor. PHP tarafı bunları
             `$request->get_param(...)` ile okuyor ve o fonksiyon İÇ İÇE BAKMAZ:
             değerler yalnız `manifest` nesnesinin içindeyken PHP üçünü de boş
             dize sanıyordu. Sonuç: Node gerçek değerlerle, PHP boş dizelerle
             imzalıyor, imza HİÇBİR ZAMAN tutmuyor ve her teslim 401
             `okami_bad_signature` alıyordu. WordPress teslim yolunun TAMAMI bu
             yüzden ölüydü ve belirti yalnızca "auth_failed" idi.
             ⚠️ Tekrar maliyetsiz: aynı değerler manifest'in içinde de duruyor,
                buradaki kopya yalnız imza sözleşmesini karşılıyor. */
          tenantId,
          documentId: document.id,
          revisionId: revision?.id || null,
          manifest: envelope?.manifest || null,
          manifestHash,
          seo: buildOkamiMeta(revision),
        },
        headers: {
          Authorization: authHeader(connection.username, password),
          ...(envelope?.headers || {}),
        },
      }
    );

    if (response.status === 401 || response.status === 403) {
      return { ok: false, reason: FAILURE_REASONS.AUTH_FAILED, detail: wpError(response) };
    }
    if (response.status === 409) {
      return { ok: false, reason: FAILURE_REASONS.CONFLICT, detail: wpError(response) };
    }
    if (response.status === 404) {
      // Eklenti kurulu değil (rota yok) ya da yazı yok. İkisi de "teslim
      // edilemedi"; kullanıcıya eklentiyi kurması söylenecek.
      return { ok: false, reason: FAILURE_REASONS.TARGET_NOT_FOUND, detail: wpError(response) };
    }
    if (response.status !== 200 || !response.data?.receipt) {
      return { ok: false, reason: FAILURE_REASONS.REJECTED, detail: wpError(response) };
    }

    return { ok: true, receipt: response.data.receipt, conflicts: response.data.conflicts || [] };
  },

  async rollback({ tenantId, document, envelope, manifestHash, requestFn = safeRequest }) {
    const resolved = await resolveConnection(tenantId);
    if (!resolved) return { ok: false, reason: FAILURE_REASONS.NOT_CONNECTED };
    const { connection, password } = resolved;

    const response = await requestFn(
      'POST',
      restUrl(connection.siteUrl, 'okami/v1/rollback'),
      {
        /* ⚠️ Teslimle AYNI imza sözleşmesi: PHP `okami_rest_rollback` da
           `okami_verify_signature`i çağırıyor, o da üst düzey tenantId /
           documentId / revisionId okuyor. Bunlar eksikken geri alma da 401
           alıyordu; yani emniyet kolunun kendisi çalışmıyordu. */
        body: {
          postId: Number(document.externalDocumentId),
          tenantId,
          documentId: document.id,
          revisionId: envelope?.manifest?.revisionId || null,
          manifestHash,
          /* ⚠️⚠️ MANİFEST GÖVDEYE KONUYOR (08-19). Eklenti geri almayı artık
             GELEN manifestin `seo` bloğundan uygulayabiliyor; yerel
             `_okami_last_known_good` yalnız manifest gelmediğinde kullanılıyor.
             Bu satır olmadan eklenti tarafındaki yetenek ÖLÜ KALIR: makbuz
             "H manifestini uyguladım" derken uygulanan şey sitenin kendi
             kopyası olur ve iki kopya ayrışabilir (`save_post` alanları
             güncelliyor ama LKG'yi tazelemiyor).
             ⚠️ İMZAYI BOZMAZ: kanonik dize gövdeyi kapsamıyor (yalnız
                metot/yol/timestamp/nonce/manifestHash). Eski sürüm eklenti bu
                alanı görmezden gelir ve yerel dala düşer, yani geriye uyumlu. */
          manifest: envelope?.manifest || null,
        },
        headers: {
          Authorization: authHeader(connection.username, password),
          ...(envelope?.headers || {}),
        },
      }
    );
    if (response.status !== 200 || !response.data?.receipt) {
      return { ok: false, reason: FAILURE_REASONS.REJECTED, detail: wpError(response) };
    }
    return { ok: true, receipt: response.data.receipt };
  },

  async verify({ document, revision, verifyLive }) {
    if (typeof verifyLive !== 'function') throw new AppError('Canlı doğrulayıcı verilmedi.', 500);
    return verifyLive({ document, revision });
  },

  /**
   * Bağlantı + ÇAKIŞMA denetimi.
   *
   * ⚠️ Çakışan eklenti bulunması bir HATA DEĞİL, bir DURUMDUR: kullanıcı iki
   *    ürünü bilerek yan yana çalıştırıyor olabilir. Yaptığımız şey durumu
   *    raporlamak ve KENDİ çıktımızın hangi kısmının durdurulduğunu söylemek.
   */
  async healthCheck({ tenantId, requestFn = safeRequest }) {
    const resolved = await resolveConnection(tenantId);
    if (!resolved) {
      return { ok: false, reason: FAILURE_REASONS.NOT_CONNECTED, checkedAt: new Date().toISOString(), conflicts: [] };
    }
    const { connection, password } = resolved;

    const response = await requestFn(
      'GET',
      restUrl(connection.siteUrl, 'okami/v1/health'),
      { headers: { Authorization: authHeader(connection.username, password) } }
    );

    if (response.status === 404) {
      return {
        ok: false,
        reason: FAILURE_REASONS.NOT_CONNECTED,
        checkedAt: new Date().toISOString(),
        conflicts: [],
        notes: 'Okami eklentisi sitede bulunamadı. Eklentiyi kurup etkinleştirin.',
      };
    }
    if (response.status !== 200) {
      return { ok: false, reason: FAILURE_REASONS.NETWORK, checkedAt: new Date().toISOString(), conflicts: [], notes: wpError(response) };
    }

    const conflicts = Array.isArray(response.data?.conflicts) ? response.data.conflicts : [];
    return {
      ok: true,
      checkedAt: new Date().toISOString(),
      pluginVersion: response.data?.version || null,
      conflicts,
      suppressedOutputs: Array.isArray(response.data?.suppressed) ? response.data.suppressed : [],
      notes: conflicts.length
        ? `Sitede başka bir SEO eklentisi aktif (${conflicts.join(', ')}). Okami yinelenen etiket üretmiyor.`
        : null,
    };
  },
};

/**
 * Revision"dan eklentinin yazacağı alan seti.
 *
 * ⚠️ GİRDİ MANİFESTTEN GELİYOR (bkz. `deliveryService.manifestliRevision`):
 *    burada yer tutucu çözümü YAPILMIYOR, yapılmamalı da. İki yerde çözmek,
 *    ikisinin ayrışması ve `manifestHash`in gerçekten uygulananı doğrulamaması
 *    demek olurdu.
 */
export function buildOkamiMeta(revision) {
  const seo = normalizeSeo(revision?.seo);
  return {
    title: seo.title,
    description: seo.metaDescription,
    canonical: seo.canonicalUrl,
    robotsIndex: seo.robotsIndex,
    robotsFollow: seo.robotsFollow,
    ogTitle: seo.ogTitle,
    ogDescription: seo.ogDescription,
    ogImage: seo.ogImageUrl,
    twitterCard: seo.twitterCard,
    schema: seo.schemaJson,
    llmsTxt: seo.llmsTxt,
    revisionId: revision?.id || null,
    contentHash: revision?.contentHash || null,
  };
}

export default wordpressConnector;
