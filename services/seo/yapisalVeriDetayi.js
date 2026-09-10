/**
 * YAPISAL VERİ DETAYI: her JSON-LD bloğunu tek tek açıp raporlamak.
 *
 * ⚠️⚠️ NEDEN VAR (2026-09-10, kullanıcı "çok daha detaylı olmalı" dedi).
 *    `geoScoringEngine.assessJsonLdSchema` TEK BİR SORU cevaplıyor: beklenen
 *    tip var mı, kaç özelliği eksik. Bir sayı döndürüyor. Ama müşteri "neden
 *    57 aldım" diye sorduğunda cevap yok. Bu modül sayı ÜRETMİYOR; sayfadaki
 *    yapısal verinin envanterini çıkarıyor.
 *
 * ⚠️⚠️ EN DEĞERLİ BULGU BOZUK JSON. Geçersiz bir JSON-LD bloğu tarayıcıda
 *    hata vermiyor, sayfa normal görünüyor ve motor o bloğu SESSİZCE atıyor.
 *    Yani kusursuz görünen bir işaretleme hiç okunmuyor olabilir. Bunu
 *    ayrı bir bulgu olarak veriyoruz çünkü skor tarafı bozuk bloğu yalnız
 *    "tip bulunamadı" diye görüyor ve sebebi söylemiyor.
 *
 * ⚠️ SKORA KARIŞMIYOR: skor `geoScoringEngine`de ve kıyaslanabilir kalmalı.
 * ⚠️ SAF: ağsız, DB'siz.
 */

import * as cheerio from 'cheerio';
import { SECTOR_SCHEMA_PROFILES } from '../geoScoringEngine.js';

const ENGEL = 'engel';
const UYARI = 'uyari';

const clean = (v) => String(v || '').replace(/\s+/g, ' ').trim();

/** `@type` tek dize ya da dizi olabiliyor; ikisini de düzleştiriyoruz. */
function tipleri(nesne) {
  const t = nesne?.['@type'];
  if (!t) return [];
  return (Array.isArray(t) ? t : [t]).map((x) => clean(x)).filter(Boolean);
}

/** `@graph` ve dizi biçimlerini tek düz listeye indiriyor. */
function varliklariTopla(kok, cikti = []) {
  if (!kok || typeof kok !== 'object') return cikti;
  if (Array.isArray(kok)) {
    kok.forEach((x) => varliklariTopla(x, cikti));
    return cikti;
  }
  if (Array.isArray(kok['@graph'])) {
    kok['@graph'].forEach((x) => varliklariTopla(x, cikti));
    /* ⚠️ `@graph` taşıyan kök nesnenin KENDİSİ de varlık olabiliyor
       (ör. WebSite + @graph). Tipi varsa listeye giriyor. */
    if (tipleri(kok).length) cikti.push(kok);
    return cikti;
  }
  if (tipleri(kok).length) cikti.push(kok);
  return cikti;
}

export function analyzeStructuredDataDetail(html) {
  const ham = String(html || '');
  if (!ham.trim()) {
    return { applicable: false, bloklar: [], varliklar: [], bulgular: [], olculenler: {}, source: 'html-yok' };
  }
  const $ = cheerio.load(ham);
  const bulgular = [];
  const ekle = (kod, seviye, baslik, detay, duzeltme = null) => bulgular.push({ kod, seviye, baslik, detay, duzeltme });

  const etiketler = $('script[type="application/ld+json"]').toArray();
  const bloklar = [];
  const varliklar = [];

  etiketler.forEach((el, i) => {
    const govde = $(el).contents().text();
    const bayt = Buffer.byteLength(govde || '', 'utf8');
    try {
      const cozulen = JSON.parse(govde);
      const bulunan = varliklariTopla(cozulen);
      bloklar.push({ sira: i + 1, gecerli: true, bayt, varlikSayisi: bulunan.length, hata: null });
      bulunan.forEach((v) => {
        const tip = tipleri(v);
        /* ⚠️⚠️ EKSİK ALANLAR VARLIK ELDEYKEN HESAPLANIYOR. İlk yazımda bu
           hesap aşağıda, ayrı bir döngüde yapılıyordu ve `v.hamAlanlar` diye
           HİÇ VAR OLMAYAN bir alana bakıyordu: sonuç sessizce "hepsi eksik"
           çıkıyor ve zaten döndürülmüyordu. Ham alanları dışa taşımak
           istemiyoruz (gereksiz veri), o yüzden karşılaştırma burada.
           ⚠️ "Önerilen", zorunlu DEĞİL: profil listeleri `geoScoringEngine`de
              de recommended olarak adlandırılmış. */
        const mevcutAlanlar = Object.keys(v);
        const eksikOnerilen = [
          ...new Set(
            tip.flatMap((t) => {
              const profil = SECTOR_SCHEMA_PROFILES[t];
              return profil ? profil.properties.filter((alan) => !mevcutAlanlar.includes(alan)) : [];
            }),
          ),
        ];
        varliklar.push({
          tipler: tip,
          id: clean(v['@id']) || null,
          ad: clean(v.name) || null,
          /* Yalnız ANAHTAR sayısı: içeriği dışa vermek gereksiz veri taşımak. */
          alanSayisi: mevcutAlanlar.filter((k) => !k.startsWith('@')).length,
          sameAs: Array.isArray(v.sameAs) ? v.sameAs.length : v.sameAs ? 1 : 0,
          eksikOnerilen,
        });
      });
    } catch (err) {
      bloklar.push({ sira: i + 1, gecerli: false, bayt, varlikSayisi: 0, hata: clean(err.message).slice(0, 120) });
    }
  });

  const bozuk = bloklar.filter((b) => !b.gecerli);
  if (bozuk.length) {
    ekle('bozukJsonLd', ENGEL, 'Bozuk JSON-LD bloğu',
      `${bozuk.length} JSON-LD bloğu ayrıştırılamıyor (ilk hata: ${bozuk[0].hata}). Sayfa normal görünüyor ama motorlar bu bloğu sessizce atıyor; işaretleme fiilen yok sayılıyor.`,
      'JSON söz dizimini düzeltin (fazladan virgül, tırnak, kaçış karakteri). Google Rich Results Test ile doğrulayın.');
  }

  if (!etiketler.length) {
    ekle('jsonLdYok', UYARI, 'Hiç JSON-LD yok',
      'Sayfada `application/ld+json` bloğu bulunamadı. Motorlar kim olduğunuzu metinden tahmin etmek zorunda kalıyor.',
      'En az bir Organization/LocalBusiness bloğu ekleyin; sayfa türüne göre Article/Product/SportsEvent de.');
  }

  /* ——— Microdata / RDFa ———
     ⚠️ BULGU DEĞİL BİLGİ: microdata geçerli bir yol, yalnız JSON-LD'ye göre
        daha zor okunuyor. "Kusur" demek yanlış olurdu. */
  const microdata = $('[itemscope]').length;
  const rdfa = $('[typeof], [vocab]').length;

  /* ——— Yinelenen varlık ———
     ⚠️ AYNI TİP İKİ KEZ, `@id`LERİ AYRI DEĞİLSE çelişki: motor hangisini
        alacağını seçiyor. `@id` farklıysa meşru (iki ayrı şube gibi). */
  const tipSayaci = new Map();
  varliklar.forEach((v) => v.tipler.forEach((t) => {
    const kayit = tipSayaci.get(t) || { adet: 0, idler: new Set() };
    kayit.adet += 1;
    if (v.id) kayit.idler.add(v.id);
    tipSayaci.set(t, kayit);
  }));
  const cakisan = [...tipSayaci.entries()].filter(([, k]) => k.adet > 1 && k.idler.size < k.adet);
  if (cakisan.length) {
    ekle('yinelenenVarlik', UYARI, 'Aynı tip birden fazla, ayırt edici `@id` yok',
      `${cakisan.map(([t, k]) => `${t} x${k.adet}`).join(', ')}. Motor hangisini asıl varlık sayacağını seçmek zorunda.`,
      'Her varlığa benzersiz bir `@id` verin ya da tekrarları birleştirin.');
  }

  /* ——— Kimlik bağlantısı ———
     ⚠️ `sameAs` motorların varlığı BİLİNEN bir kayda bağlamasını sağlıyor
        (Vikipedi, LinkedIn, resmi profiller). Yoksa varlık "isimsiz" kalıyor. */
  const kimlikVarliklari = varliklar.filter((v) => v.tipler.some((t) => /Organization|LocalBusiness|Person|SportsTeam|NewsMediaOrganization/i.test(t)));
  if (kimlikVarliklari.length && kimlikVarliklari.every((v) => v.sameAs === 0)) {
    ekle('sameAsYok', UYARI, 'Kimlik bağlantısı (`sameAs`) yok',
      'Kuruluş/kişi varlığında `sameAs` yok. Motorlar bu varlığı bilinen bir kayda (Vikipedi, LinkedIn, resmi profiller) bağlayamıyor.',
      'Varlığa `sameAs` dizisi ekleyin: resmi sosyal profiller, Vikipedi/Wikidata sayfası.');
  }

  /* ——— Profil bazlı eksik alan ———
     ⚠️ Yalnız PROFİLİ OLAN tipler konuşuluyor; tanımadığımız bir tip için
        "eksik alan" listelemek uydurma olurdu. */
  const eksikTasiyan = varliklar.filter((v) => v.eksikOnerilen && v.eksikOnerilen.length);
  if (eksikTasiyan.length) {
    const ornek = eksikTasiyan
      .slice(0, 3)
      .map((v) => `${v.tipler.join('/')}: ${v.eksikOnerilen.join(', ')}`)
      .join(' · ');
    ekle('eksikOnerilenAlan', UYARI, 'Önerilen alanlar eksik',
      `${eksikTasiyan.length} varlıkta önerilen alanlar yok (${ornek}). Motor varlığı tanıyor ama hakkında az şey biliyor.`,
      'Bu alanları JSON-LD bloğuna ekleyin; hepsi zaten sitede var olan bilgiler.');
  }

  return {
    applicable: true,
    bloklar,
    varliklar,
    bulgular,
    olculenler: {
      jsonLdBlok: etiketler.length,
      bozukBlok: bozuk.length,
      varlikSayisi: varliklar.length,
      farkliTip: tipSayaci.size,
      tipler: [...tipSayaci.keys()].sort(),
      microdataOge: microdata,
      rdfaOge: rdfa,
      idliVarlik: varliklar.filter((v) => v.id).length,
      sameAsliVarlik: varliklar.filter((v) => v.sameAs > 0).length,
    },
    source: 'html',
  };
}

export default { analyzeStructuredDataDetail };
