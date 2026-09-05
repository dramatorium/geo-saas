/**
 * SKILL KÜTÜPHANESİ nöbetçileri (katalog M).
 *
 * ⚠️⚠️ DÖRT ASIL İDDİA:
 *    1. SKILL BİR UYGULAMA DEĞİL, BİR SÖZLEŞMEDİR. Katalogdaki yeteneklerin
 *       çoğunun kodu zaten var; skill katmanı onları YENİDEN YAZMIYOR.
 *    2. UYGULAMASI OLMAYAN SKILL "VAR" GÖRÜNMÜYOR ve listeden GİZLENMİYOR.
 *       Gizlemek, ürünün ne yapıp ne yapamadığını görünmez kılardı.
 *    3. ŞEMA SÜS DEĞİL: girdi çalıştırmadan önce, çıktı sonra doğrulanıyor.
 *    4. ÖRNEKLER ŞEMAYA UYMAK ZORUNDA. Uymayan bir örnek, kullanıcıya
 *       çalışmayan bir kullanım gösterir; dokümantasyonun en sinsi yalanı.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  SKILLER, skillAl, skilleriAra, skillOzeti, skillCalistir, kayitlariDogrula,
} from '../services/skills/kayit.js';
import { skillDogrula, skillGorunumu, ALANLAR, ARACLAR } from '../services/skills/sozlesme.js';
import { semaDogrula } from '../services/agents/sema.js';
import { ARACLAR as AJAN_ARACLARI } from '../services/agents/manifest.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* ───────────────── sözleşme ───────────────── */

test('⚠️⚠️ HER SKILL SÖZLEŞMESİNİ EKSİKSİZ TAŞIYOR', () => {
  assert.ok(SKILLER.length >= 30, `beklenenden az skill: ${SKILLER.length}`);
  for (const s of SKILLER) {
    assert.doesNotThrow(() => skillDogrula(s), `${s.ad}: sözleşme bozuk`);
  }
});

test('⚠️⚠️ ÖRNEKLER GİRDİ ŞEMASINA UYUYOR', () => {
  /* Uymayan bir örnek kullanıcıya çalışmayan bir kullanım gösterir ve kimse
     test etmediği için yıllarca öyle kalır. */
  for (const s of SKILLER) {
    for (const [i, o] of s.ornekler.entries()) {
      const r = semaDogrula(s.girdiSemasi, o.girdi);
      assert.equal(r.gecerli, true, `${s.ad}: ${i}. örnek şemaya uymuyor -> ${r.hatalar.join('; ')}`);
    }
  }
});

test('⚠️ skill adları tekil ve aranabilir biçimde', () => {
  const adlar = SKILLER.map((s) => s.ad);
  assert.equal(new Set(adlar).size, adlar.length, 'çift skill adı var (biri diğerini gölgeler)');
  for (const ad of adlar) assert.match(ad, /^[a-z0-9-]+$/, `${ad}: ad biçimi bozuk`);
});

test('⚠️⚠️ ARAÇ SÖZLÜĞÜ AJAN MANİFESTİYLE AYNI', () => {
  /* İki ayrı araç listesi, "bu skill neye erişebilir" sorusunun iki cevabı
     demekti ve biri güncellenmeyi unuturdu. */
  assert.deepEqual([...ARACLAR].sort(), [...AJAN_ARACLARI].sort(),
    'skill ve ajan araç sözlükleri ayrışmış');
});

test('⚠️ kalite kuralları ölçülebilir cümleler (temenni değil)', () => {
  for (const s of SKILLER) {
    assert.ok(s.kaliteKurallari.length, `${s.ad}: kalite kuralı yok`);
    for (const k of s.kaliteKurallari) {
      assert.match(k.kod, /^[A-Z0-9_]+$/);
      assert.ok(k.kural.length >= 10, `${s.ad}/${k.kod}: kural yazılmamış`);
    }
  }
});

/* ───────────────── dürüstlük: ne var, ne yok ───────────────── */

test('⚠️⚠️ UYGULAMASI OLMAYAN SKILL EKSİĞİNİ YAZIYOR', () => {
  /* "Yakında" bilgi vermez; "topical map üreticisi yazılmadı" verir. */
  const eksikler = SKILLER.filter((s) => typeof s.uygulama !== 'function');
  assert.ok(eksikler.length > 0, 'ön koşul: katalogda henüz yazılmamış skill var');
  for (const s of eksikler) {
    assert.ok(s.eksik && s.eksik.length >= 10, `${s.ad}: eksiği yazılmamış`);
    assert.ok(!/yakında|çok yakında/i.test(s.eksik), `${s.ad}: "yakında" bilgi vermiyor`);
  }
});

test('⚠️⚠️ UYGULANMAMIŞ SKILL LİSTEDEN GİZLENMİYOR', () => {
  const hepsi = skilleriAra({});
  const uygulanmayan = hepsi.filter((s) => !s.uygulandi);
  assert.ok(uygulanmayan.length > 0, 'uygulanmamış skiller listeden düşürülmüş');
  for (const s of uygulanmayan) assert.ok(s.eksik, `${s.ad}: sebebi listede görünmüyor`);
});

test('⚠️ özet, kaçının GERÇEKTEN çalıştığını söylüyor', () => {
  const o = skillOzeti();
  assert.equal(o.toplam, SKILLER.length);
  assert.equal(o.uygulanan + o.uygulanmayan, o.toplam);
  assert.ok(o.uygulanmayan > 0, 'eksik sayısı gizlenmiş');
  for (const a of o.alanlar) {
    assert.ok(ALANLAR.includes(a.alan));
    assert.ok(a.uygulanan <= a.toplam);
  }
});

test('⚠️⚠️ HEM UYGULAMA HEM "EKSİK" OLAMAZ', () => {
  assert.throws(() => skillDogrula({
    ad: 'test-skill', surum: 1, alan: 'seo', amac: 'x',
    girdiSemasi: {}, ciktiSemasi: {}, sahip: 'elle', izinliAraclar: [],
    kaliteKurallari: [{ kod: 'K', kural: 'ölçülebilir bir kural' }],
    ornekler: [{ girdi: {} }],
    uygulama: () => ({}), eksik: 'bir şey eksik',
  }), /ikisi birden olamaz/);
});

/* ───────────────── şema gerçekten devrede ───────────────── */

test('⚠️⚠️ ŞEMAYA UYMAYAN GİRDİ ÇALIŞTIRILMIYOR', async () => {
  await assert.rejects(
    () => skillCalistir('utm-builder', { url: 'https://x.com' }),
    (e) => {
      assert.equal(e.statusCode ?? e.status, 400);
      assert.equal(e.details?.code ?? e.code, 'SKILL_INPUT_INVALID');
      return true;
    }
  );
});

test('⚠️ bilinmeyen alan girdide reddediliyor (beyaz liste)', async () => {
  await assert.rejects(
    () => skillCalistir('utm-builder', {
      url: 'https://x.com', source: 'a', medium: 'b', campaign: 'c', gizli: 'x',
    }),
    /bilinmeyen alan: gizli/
  );
});

test('⚠️⚠️ UYGULANMAMIŞ SKILL SESSİZCE BOŞ DÖNMÜYOR (501 + sebep)', async () => {
  /* Boş sonuç, çalışan ama sonuç bulamayan bir skill'le karışırdı. */
  await assert.rejects(
    /* ⚠️ Uygulanmamış bir skill seçiliyor; `topical-map` bu turda GERÇEKTEN
       yazıldı ve artık çalışıyor. Testin uygulanmamış bir örneğe ihtiyacı var. */
    () => skillCalistir('personal-brand', { tenantId: 'x' }),
    (e) => {
      assert.equal(e.statusCode ?? e.status, 501);
      assert.equal(e.details?.code ?? e.code, 'SKILL_NOT_IMPLEMENTED');
      assert.ok(e.details?.eksik, 'eksiği söylenmiyor');
      return true;
    }
  );
});

/** Sınama için asgari geçerli skill. */
function sahteSkill(fark = {}) {
  return {
    ad: 'deneme-skill', surum: 1, alan: 'seo', amac: 'Sınama amaçlı.',
    girdiSemasi: { deger: { tur: 'metin', zorunlu: true, enFazla: 100 } },
    ciktiSemasi: { sonuc: { tur: 'tamsayi', zorunlu: true, enAz: 0 } },
    sahip: 'elle', izinliAraclar: [],
    kaliteKurallari: [{ kod: 'DENEME', kural: 'Ölçülebilir bir sınama kuralı.' }],
    ornekler: [{ girdi: { deger: 'x' } }],
    uygulama: () => ({ sonuc: 1 }),
    ...fark,
  };
}

test('⚠️⚠️ SÖZLEŞMEYE UYMAYAN ÇIKTI GEÇİRİLMİYOR (502)', async () => {
  /* ⚠️ BU TESTİ MUTASYON ZORLADI: çıktı kapısını kaldıran sürüm yeşil
     kalıyordu, çünkü gerçek skill'lerin hepsi açık seçim yapıyor ve şemayı
     hiç ihlal etmiyor. Kapının GERÇEKTEN çalıştığı, sözleşmeyi bilerek ihlal
     eden bir kayıtla sınanıyor. Sözleşmeye uymayan bir çıktıyı geçirmek,
     tüketicinin ona güvenip karar vermesi demek. */
  const kayit = [sahteSkill({ uygulama: () => ({ sonuc: 'sayı değil' }) })];
  await assert.rejects(
    () => skillCalistir('deneme-skill', { deger: 'x' }, { kayit }),
    (e) => {
      assert.equal(e.statusCode ?? e.status, 502);
      assert.equal(e.details?.code ?? e.code, 'SKILL_OUTPUT_INVALID');
      return true;
    }
  );

  /* Sözleşmeye uyan hâli geçmeli (kapı her şeyi reddetmiyor). */
  const iyi = await skillCalistir('deneme-skill', { deger: 'x' }, { kayit: [sahteSkill()] });
  assert.equal(iyi.sonuc.sonuc, 1);
});

test('⚠️⚠️ UYGULAMASI YOKKEN EKSİĞİ YAZILMAMIŞ SKILL REDDEDİLİYOR', () => {
  /* ⚠️ Mutasyon kaçırmıştı: kuralın kendisi sınanmıyordu. Eksiği yazılmayan
     bir skill, katalogda sebepsiz bir boşluk olarak kalırdı. */
  const { uygulama, ...uygulamasiz } = sahteSkill();
  assert.throws(() => skillDogrula(uygulamasiz), /NEYİN eksik olduğu yazılmamış/);
  assert.doesNotThrow(() => skillDogrula({ ...uygulamasiz, eksik: 'Üretici henüz yazılmadı.' }));
  assert.throws(() => skillDogrula({ ...uygulamasiz, eksik: 'kısa' }), /NEYİN eksik/);
});

test('⚠️⚠️ ŞEMAYA UYMAYAN ÖRNEK AÇILIŞTA REDDEDİLİYOR', () => {
  /* ⚠️ Mutasyon kaçırmıştı: kontrol modül yüklenirken koşuyordu ve nöbetçi
     onu gözlemleyemiyordu. Artık aynı fonksiyon dışa açık. */
  assert.throws(
    () => kayitlariDogrula([sahteSkill({ ornekler: [{ girdi: { yanlisAlan: 'x' } }] })]),
    /örnek girdi şemasına uymuyor/
  );
  assert.doesNotThrow(() => kayitlariDogrula([sahteSkill()]));
});

test('⚠️ çift skill adı reddediliyor (biri diğerini gölgeler)', () => {
  assert.throws(() => kayitlariDogrula([sahteSkill(), sahteSkill()]), /iki kez kayıtlı/);
});

test('bilinmeyen skill 404', async () => {
  await assert.rejects(() => skillCalistir('olmayan-skill', {}), /Bilinmeyen skill/);
  assert.throws(() => skillAl('olmayan-skill'), /Bilinmeyen skill/);
});

/* ───────────────── gerçekten çalışan bir skill ───────────────── */

test('utm-builder çalışıyor ve mevcut sorguyu KORUYOR', async () => {
  const r = await skillCalistir('utm-builder', {
    url: 'https://ornek.com/urun?renk=mavi',
    source: 'linkedin', medium: 'social', campaign: 'bahar',
  });
  const u = new URL(r.sonuc.url);
  assert.equal(u.searchParams.get('renk'), 'mavi', 'mevcut sorgu parametresi silindi');
  assert.equal(u.searchParams.get('utm_source'), 'linkedin');
  assert.equal(r.surum, 1);
});

test('⚠️⚠️ `javascript:` ŞEMASI REDDEDİLİYOR', async () => {
  /* UTM'li bağlantı panelde ve gönderide tıklanabilir gösteriliyor. */
  await assert.rejects(
    () => skillCalistir('utm-builder', {
      url: 'javascript:alert(1)', source: 'a', medium: 'b', campaign: 'c',
    }),
    /http ve https/
  );
});

test('seo-audit skill\'i mevcut denetleyiciye bağlı (yeniden yazılmamış)', async () => {
  const r = await skillCalistir('seo-audit', {
    html: '<html lang="tr"><head><title>Deneme başlığı burada</title></head><body><h1>Başlık</h1></body></html>',
  });
  assert.ok(Number.isInteger(r.sonuc.score), 'puan üretilmedi');
  assert.ok(Array.isArray(r.sonuc.checks));
});

/* ───────────────── yeniden yazım yok ───────────────── */

/**
 * Skill klasöründeki ALTYAPI dosyaları: bunlar skill tanımlamıyor.
 *
 * ⚠️⚠️ MUAFİYET AÇIKÇA YAZILI ve gerekçeli. Nöbetçi eskiden `['seo.js',
 *    'icerik.js', 'sosyal.js']` diye ELLE YAZILMIŞ bir listeyi geziyordu;
 *    `uretim.js` (beş üretim skill'i, LLM çağıran en riskli grup) o listede
 *    olmadığı için hiç DENETLENMİYORDU ve klasöre eklenecek her yeni skill
 *    dosyası da sessizce denetim dışında kalırdı. Artık klasörün tamamı
 *    geziliyor; muaf olan dosya BURAYA yazılmak zorunda, yani muafiyet bir
 *    karar olarak görünür oluyor.
 */
const ALTYAPI = Object.freeze({
  'sozlesme.js': 'Skill sözleşmesi ve doğrulayıcı; skill tanımlamıyor.',
  'kayit.js': 'Kayıt defteri; skill tanımlamıyor.',
  /* ⚠️ Veri katmanı BİLEREK muaf: skill dosyalarının veritabanına dokunmaması
     kuralının ta kendisi bu dosyanın var olma sebebi. Okuma işi tek yerde
     toplanıyor ki skill'ler sözleşme olarak kalabilsin. */
  'veri.js': 'Skill katmanının TEK veri erişim noktası; kuralın istisnası değil, uygulayıcısı.',
});

test('⚠️⚠️ SKILL KATMANI MEVCUT MOTORLARI YENİDEN YAZMIYOR', () => {
  /* Yeniden yazmak, aynı işi yapan ikinci bir sistem üretirdi ve iki sürüm er
     ya da geç ayrışırdı. Skill dosyaları bağlanan fonksiyonu IMPORT etmeli. */
  const dosyalar = readdirSync(path.join(KOK, 'services/skills'))
    .filter((f) => f.endsWith('.js') && !(f in ALTYAPI));

  /* ⚠️ Klasörün boşalması ya da adların değişmesi nöbetçiyi SESSİZCE etkisiz
     bırakırdı: sıfır dosya gezen bir döngü her zaman yeşil. */
  assert.ok(dosyalar.length >= 4, `skill dosyası bulunamadı (${dosyalar.length}); nöbetçi boşa dönüyor`);
  assert.ok(dosyalar.includes('uretim.js'), 'üretim skill\'leri denetim dışında kalmış');

  for (const f of dosyalar) {
    const kod = readFileSync(path.join(KOK, 'services/skills', f), 'utf8');
    const importSayisi = [...kod.matchAll(/^import .* from '\.\.?\//gm)].length;
    assert.ok(importSayisi >= 3, `${f}: mevcut motorlara bağlanmıyor (${importSayisi} import)`);
    /* Skill dosyasında ağ çağrısı ya da veritabanı erişimi OLMAMALI: o işler
       bağlandığı katmanın. */
    const govde = kod.replace(/\/\*[\s\S]*?\*\//g, '');
    for (const yasak of ['axios', 'prisma', 'createHash(', 'fetch(']) {
      assert.ok(!govde.includes(yasak), `${f}: skill katmanı kendi başına iş yapıyor (${yasak})`);
    }
  }
});

test('⚠️⚠️ MUAF DOSYALAR GERÇEKTEN VAR (ölü muafiyet yok)', () => {
  /* Var olmayan bir dosya için yazılmış muafiyet, listeyi okuyanı yanıltır ve
     dosya adı değişince muafiyet sessizce yanlış dosyayı kapsayabilir. */
  const mevcut = new Set(readdirSync(path.join(KOK, 'services/skills')));
  for (const [ad, gerekce] of Object.entries(ALTYAPI)) {
    assert.ok(mevcut.has(ad), `muafiyet listesinde olmayan dosya: ${ad}`);
    assert.ok(gerekce.length > 20, `${ad}: muafiyet gerekçesi yazılmamış`);
  }
});

test('⚠️ `izinliAraclar` panele SIZMIYOR', () => {
  /* Hangi skill'in hangi iç aracı çağırabildiği bir güvenlik ayrıntısı; aynı
     karar ajan manifestinde de verildi. */
  for (const s of SKILLER) {
    const g = skillGorunumu(s);
    assert.ok(!('izinliAraclar' in g), `${s.ad}: iç araç listesi dışarı veriliyor`);
    assert.ok(!('uygulama' in g), `${s.ad}: uygulama fonksiyonu dışarı veriliyor`);
  }
});

/* ───────────────── arama ───────────────── */

test('arama ada, amaca ve alana göre süzüyor', () => {
  assert.ok(skilleriAra({ q: 'seo' }).length > 0);
  assert.ok(skilleriAra({ alan: 'sosyal' }).every((s) => s.alan === 'sosyal'));
  const yalniz = skilleriAra({ yalnizUygulanan: true });
  assert.ok(yalniz.every((s) => s.uygulandi), 'süzgeç uygulanmamışları geçirdi');
  assert.ok(yalniz.length < SKILLER.length, 'süzgeç hiçbir şeyi elemiyor');
});

test('⚠️ arama Türkçe büyük/küçük harfe takılmıyor', () => {
  assert.equal(skilleriAra({ q: 'İÇERİK' }).length, skilleriAra({ q: 'içerik' }).length);
});
