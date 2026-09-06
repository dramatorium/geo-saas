/**
 * SOSYAL ve DAĞITIM skill'leri.
 *
 * ⚠️⚠️ HİÇBİRİ YAYIN YAPMIYOR. Sosyal katmanın tamamı taslak modunda
 *    (`services/social/`); Reddit ve Hacker News KALICI olarak elle, X ve
 *    LinkedIn ise OAuth uygulaması olmadığı için bugün elle. Skill'lerin
 *    `izinliAraclar` listesinde yayın aracı YOK ve olamaz.
 */

import { kurallariDenetle } from '../social/kuralDenetimi.js';
import { platformAl, PLATFORM_ADLARI } from '../social/platformlar.js';
import { kendiAlanAdiOku } from './veri.js';
import { taslakYaz } from '../social/gonderi.js';
import { kampanyaAc } from '../influencer/kampanya.js';
import { uretimOnizlemesi } from '../ugc/istek.js';

const METIN = (zorunlu = true, enFazla = 4000) => Object.freeze({ tur: 'metin', zorunlu, enFazla });
const KIMLIK = Object.freeze({ tur: 'metin', zorunlu: true, enAz: 1, enFazla: 64 });
const PLATFORM = Object.freeze({ tur: 'metin', zorunlu: true, secenekler: Object.freeze([...PLATFORM_ADLARI]) });

/** Platform başına taslak skill'i; dördü de aynı sözleşmeyi paylaşıyor. */
function gonderiSkilli({ ad, platform, amac }) {
  const p = platformAl(platform);
  return Object.freeze({
    ad,
    surum: 1,
    alan: 'sosyal',
    amac,
    girdiSemasi: Object.freeze({
      tenantId: KIMLIK,
      metin: METIN(true, 80000),
      baslik: METIN(false, 300),
      hedef: METIN(false, 200),
      aciklama: METIN(false, 500),
    }),
    ciktiSemasi: Object.freeze({
      id: METIN(false, 64),
      durum: Object.freeze({ tur: 'metin', zorunlu: false, enFazla: 40 }),
      kuralGecti: Object.freeze({ tur: 'mantik', zorunlu: false }),
    }),
    sahip: 'elle',
    /* ⚠️⚠️ YAYIN ARACI YOK. Bu liste skill'in yapabileceklerinin tamamı.
       ⚠️⚠️ `llm.uret` DE YOK ve bu bir düzeltme (09-06 denetimi). Beyan
          ediliyordu ama uygulama hiç model çağırmıyor: `taslakYaz` saf, metni
          kullanıcı veriyor ve skill yalnız kural denetimi yapıyor. Sonuç,
          kullanıcıya her çalıştırmada boşuna "ücret doğurur" onayı
          sorulmasıydı. Yanlış yönde bir beyan da beyanın kendisini
          değersizleştiriyor: her şeye "para harcar" diyen bir işaret
          okunmaz olur. */
    izinliAraclar: Object.freeze(['tenant.oku', 'tenant.yaz']),
    kaliteKurallari: Object.freeze([
      Object.freeze({
        kod: 'YAYIN_YOK',
        kural: p.otomatikYayin
          ? 'Bu platform teknik olarak yayına açık ama bağlantı yok; taslak kalır, kullanıcı paylaşır.'
          : 'Topluluk kuralları otomatik gönderimi yasaklıyor; taslak kalır, kullanıcı kendi hesabından paylaşır.',
      }),
      Object.freeze({ kod: 'KURAL_DENETIMI', kural: 'Uzunluk, bağlantı sayısı, öz-tanıtım oranı ve açıklama yükümlülüğü mekanik olarak denetlenir.' }),
      Object.freeze({ kod: 'DENETIM_TAMAMI_DEGIL', kural: 'Topluluğa özel kurallar ve editoryal yargı ölçülemez; son karar kullanıcınındır.' }),
    ]),
    ornekler: Object.freeze([
      Object.freeze({ girdi: { tenantId: 'kiraci-kimligi', metin: 'Topluluğa değer katan bir gönderi metni.', aciklama: 'kurucusuyum' } }),
    ]),
    /* ⚠️⚠️ `kendiAlanAdi` GEÇİRİLİYOR (09-06 düzeltmesi). Geçirilmediğinde
       öz-tanıtım oranı hep "ölçülemedi" (uyarı) kalıyordu; AYNI gönderi HTTP
       ucundan yazılsaydı ENGEL alabilirdi. Yani bir taslağın hangi denetimden
       geçtiği, hangi kapıdan yazıldığına bağlıydı ve skill yolu daha gevşekti.
       ⚠️ Kalıcı çözüm hesabı `services/social/gonderi.js` içine taşımak, yani
          `taslakYaz`ın kendisinin okuması; o zaman iki çağıran da parametre
          geçirmez ve kapı unutulamaz. Bugün iki kopya var ve `veri.js`teki
          not bunu söylüyor. */
    uygulama: async ({ tenantId, metin, baslik, hedef, aciklama }) => {
      const g = await taslakYaz({
        tenantId, platform, metin, baslik, hedef, aciklama,
        kendiAlanAdi: await kendiAlanAdiOku(tenantId),
      });
      return { id: g.id, durum: g.durum, kuralGecti: g.kuralRaporu?.gecti === true };
    },
  });
}

export const SOSYAL_SKILLERI = Object.freeze([
  gonderiSkilli({ ad: 'reddit-post', platform: 'reddit', amac: 'Reddit için topluluk diline uygun gönderi taslağı hazırlar.' }),
  gonderiSkilli({ ad: 'hackernews-post', platform: 'hackernews', amac: 'Hacker News için başlık ve ilk yorum taslağı hazırlar.' }),
  gonderiSkilli({ ad: 'x-post', platform: 'x', amac: 'X için kısa gönderi taslağı hazırlar.' }),
  gonderiSkilli({ ad: 'linkedin-post', platform: 'linkedin', amac: 'LinkedIn için profesyonel gönderi taslağı hazırlar.' }),

  Object.freeze({
    ad: 'platform-rules',
    surum: 1,
    alan: 'sosyal',
    amac: 'Bir gönderi taslağını platform kurallarına göre denetler.',
    girdiSemasi: Object.freeze({
      platform: PLATFORM,
      metin: METIN(true, 80000),
      aciklama: METIN(false, 500),
      kendiAlanAdi: METIN(false, 200),
    }),
    ciktiSemasi: Object.freeze({
      gecti: Object.freeze({ tur: 'mantik', zorunlu: true }),
      engeller: Object.freeze({ tur: 'dizi', zorunlu: true }),
      uyarilar: Object.freeze({ tur: 'dizi', zorunlu: true }),
    }),
    sahip: 'elle',
    izinliAraclar: Object.freeze([]),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'DETERMINISTIK', kural: 'Denetim bir modele sorulmaz; mekanik olarak ölçülür.' }),
      Object.freeze({ kod: 'ACIKLAMA_ENGEL', kural: 'Markayla ilişkiyi gizlemek uyarı değil ENGELDİR.' }),
      Object.freeze({ kod: 'OLCULEMEDIYSE_GECTI_DEMEZ', kural: 'Öz-tanıtım oranı ölçülemediyse "geçti" denmez, ayrı uyarı üretilir.' }),
    ]),
    ornekler: Object.freeze([
      Object.freeze({ girdi: { platform: 'reddit', metin: 'Harika bir araç var: https://ornek.com', aciklama: 'kurucusuyum', kendiAlanAdi: 'ornek.com' } }),
    ]),
    uygulama: ({ platform, metin, aciklama, kendiAlanAdi }) => {
      const r = kurallariDenetle({ platform, metin, aciklama, kendiAlanAdi });
      return { gecti: r.gecti, engeller: r.engeller, uyarilar: r.uyarilar };
    },
  }),

  Object.freeze({
    ad: 'influencer-campaign',
    surum: 1,
    alan: 'buyume',
    amac: 'Influencer kampanyası açar ve TAKİP eder; erişim ve ödeme yapmaz.',
    girdiSemasi: Object.freeze({
      tenantId: KIMLIK,
      ad: METIN(true, 200),
      hedef: METIN(false, 1000),
      platform: METIN(false, 40),
      butceMikroUsd: Object.freeze({ tur: 'tamsayi', zorunlu: false, enAz: 0 }),
      reklamAciklamasi: METIN(false, 100),
    }),
    ciktiSemasi: Object.freeze({ id: METIN(false, 64), durum: METIN(false, 40) }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['tenant.oku', 'tenant.yaz']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'ULASIM_YOK', kural: 'Bu skill kimseye ulaşmaz, sözleşme yapmaz, ödeme yapmaz; yalnız kaydı tutar.' }),
      Object.freeze({ kod: 'METRIK_UYDURULMAZ', kural: 'Takipçi sayısı ve etkileşim oranı için kolon bile yoktur; o sayılar veri sağlayıcısı gerektirir.' }),
      Object.freeze({ kod: 'REKLAM_ACIKLAMASI_YASAL', kural: 'Ücretli işbirliği açıklaması yazılmadan kampanya yürütülemez.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi', ad: 'Bahar kampanyası', reklamAciklamasi: '#işbirliği' } })]),
    uygulama: async ({ tenantId, ad, hedef, platform, butceMikroUsd, reklamAciklamasi }) => {
      const k = await kampanyaAc({ tenantId, ad, hedef, platform, butceMikroUsd, reklamAciklamasi });
      return { id: k.id, durum: k.durum };
    },
  }),

  Object.freeze({
    ad: 'ugc-video',
    surum: 1,
    alan: 'buyume',
    amac: 'Kısa video için üretim tarifi (senaryo, hook, sahne) hazırlar.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK, istek: METIN(true, 4000) }),
    ciktiSemasi: Object.freeze({
      gercekVideo: Object.freeze({ tur: 'mantik', zorunlu: true }),
      maliyetMikroUsd: Object.freeze({ tur: 'tamsayi', zorunlu: false, enAz: 0 }),
      not: METIN(false, 500),
    }),
    sahip: 'elle',
    /* ⚠️⚠️ `llm.uret` KALDIRILDI (09-06 denetimi): uygulama `uretimOnizlemesi()`
       çağırıyor ve o saf bir fonksiyon, hiçbir model çağrısı yok. Sağlayıcı
       bağlandığı gün bu satır geri gelmeli ve yanına künye yazılmalı;
       `skillDogrula` ikisini birbirine bağlıyor, yani unutulamaz. */
    izinliAraclar: Object.freeze(['tenant.oku', 'tenant.yaz']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'VIDEO_URETILMIYOR', kural: 'Ücretli video sağlayıcısı seçilmedi; üretilen şey bir tariftir, dosya değil.' }),
      Object.freeze({ kod: 'MALIYET_SIFIR_DEGIL', kural: 'Sağlayıcı yokken maliyet 0 değil BİLİNMİYOR olarak bildirilir.' }),
      Object.freeze({ kod: 'ONAYSIZ_URETIM_YOK', kural: 'Yalnız onaylanmış istek üretilir; sağlayıcı bağlandığı gün onaysız harcama olmasın.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi', istek: '15 saniyelik ürün tanıtımı' } })]),
    uygulama: () => {
      const on = uretimOnizlemesi();
      return { gercekVideo: on.gercekVideo, maliyetMikroUsd: on.maliyetMikroUsd ?? undefined, not: on.not ?? undefined };
    },
  }),

  Object.freeze({
    ad: 'utm-builder',
    surum: 1,
    alan: 'analitik',
    amac: 'Kampanya bağlantısına UTM parametreleri ekler.',
    girdiSemasi: Object.freeze({
      url: METIN(true, 2000),
      source: METIN(true, 100),
      medium: METIN(true, 100),
      campaign: METIN(true, 100),
      content: METIN(false, 100),
      term: METIN(false, 100),
    }),
    ciktiSemasi: Object.freeze({ url: METIN(false, 2500) }),
    sahip: 'elle',
    izinliAraclar: Object.freeze([]),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'MEVCUT_SORGU_KORUNUR', kural: 'Adresteki mevcut sorgu parametreleri silinmez.' }),
      Object.freeze({ kod: 'GECERSIZ_ADRES_REDDEDILIR', kural: 'Ayrıştırılamayan adres sessizce düzeltilmez, reddedilir.' }),
      Object.freeze({ kod: 'SEMA_KISITI', kural: 'Yalnız http ve https kabul edilir; javascript: gibi şemalar reddedilir.' }),
    ]),
    ornekler: Object.freeze([
      Object.freeze({ girdi: { url: 'https://ornek.com/urun', source: 'linkedin', medium: 'social', campaign: 'bahar' } }),
    ]),
    uygulama: ({ url, source, medium, campaign, content, term }) => {
      let u;
      try { u = new URL(url); } catch { throw new Error('Adres ayrıştırılamadı.'); }
      /* ⚠️ `javascript:` ve `data:` reddediliyor: UTM'li bir bağlantı panelde
         ve gönderide tıklanabilir hâlde gösteriliyor. */
      if (!['http:', 'https:'].includes(u.protocol)) throw new Error('Yalnız http ve https adresleri kabul edilir.');
      for (const [k, v] of [
        ['utm_source', source], ['utm_medium', medium], ['utm_campaign', campaign],
        ['utm_content', content], ['utm_term', term],
      ]) {
        if (v) u.searchParams.set(k, v);
      }
      return { url: u.toString() };
    },
  }),
]);

export default { SOSYAL_SKILLERI };
