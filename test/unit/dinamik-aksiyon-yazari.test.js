/**
 * Öncelikli Aksiyonlar — LLM üretiminin KAPALI DÜNYA kapıları.
 *
 * ⚠️⚠️ BU DOSYANIN ASIL İŞİ ÜRETİMİ DEĞİL REDDİ ÖLÇMEK. Aksiyon metni artık
 *    modelden geliyor; ürünün "ölçmediğini gösterme" sözünü ayakta tutan tek
 *    şey `dogrula`. Bir kapı sessizce açılırsa panelde uydurma bir yüzde
 *    görünür ve hiçbir şey kırılmaz. O yüzden her kapının KENDİ testi var.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  dogrula,
  jsonAyikla,
  sayilariCikar,
  izinliSayilar,
  olgulariTopla,
  olguOzeti,
  dinamikAksiyonlar,
} from '../../services/insights/actionWriter.js';

/** Gerçekçi bir olgu paketi: iki seçilebilir aksiyon, iki ölçülmüş sorgu. */
function olgular() {
  return olgulariTopla({
    tenant: { name: 'Lagant Yapı', businessType: 'asbest sökümü' },
    clientScore: 38,
    avgCompetitorScore: 52,
    aiKilitli: false,
    coaching: {
      failingQueries: [
        { query: 'istanbul asbest sökümü firması', score: 12, totalRuns: 40 },
        { query: 'asbest raporu nasıl alınır', score: 0, totalRuns: 40 },
      ],
      reasons: [{ code: 'low_visibility', severity: 'high', title: 'Düşük görünürlük', evidence: 'x' }],
      actions: [
        {
          code: 'niyet_icerik_blogu',
          priority: 'high',
          title: 'Görünmediğiniz sorgular için içerik bloğu ekle',
          why: 'Marka-nötr sorgularda kayıp var.',
          targetQueries: ['istanbul asbest sökümü firması'],
          suggestedSections: ['Hizmet kapsamı', 'SSS'],
        },
        {
          code: 'sss_genislet',
          priority: 'medium',
          title: 'SSS bölümünü genişlet',
          why: 'FAQPage AI özetlerine giriyor.',
          targetQueries: [],
          suggestedSections: ['SSS'],
        },
      ],
    },
  });
}

function gecerliAksiyon(uzerine = {}) {
  return {
    kod: 'niyet_icerik_blogu',
    oncelik: 'high',
    efor: 'medium',
    baslik: 'Asbest söküm sayfasına yetki ve süreç bölümü ekle',
    neden: 'Marka-nötr aramalarda görünmüyorsunuz.',
    nasil: 'Hizmet sayfasına Bakanlık yetki belgesi, laboratuvar süreci ve bertaraf adımlarını yazın.',
    hedefSorgular: ['istanbul asbest sökümü firması'],
    ...uzerine,
  };
}

/* ─────────────── Kapı 1: KOD KÜMESİ ─────────────── */

test('KAPI 1: modelin uydurdugu aksiyon kodu TUM yaniti reddeder', () => {
  /* Model "sosyal medyaya yatirim yapin" gibi urunun HIC olcmedigi bir is turu
     onerirse, kullanici olculmemis bir tavsiyeyi Okami olcmus gibi okur. */
  const sonuc = dogrula({ aksiyonlar: [gecerliAksiyon({ kod: 'sosyal_medya_yatirimi' })] }, olgular());
  assert.equal(sonuc.ok, false);
  assert.match(sonuc.sebep, /^bilinmeyen_kod/);
});

test('KAPI 1: TETIKLENMEMIS aksiyon geri getirilemez', () => {
  /* `injector_dogrula` gecerli bir kod ama BU kiracida tetiklenmedi (kurulum
     zaten dogrulanmis). Modelin onu listeye eklemesi, yapilmis bir isi tekrar
     istemek olurdu. */
  const sonuc = dogrula({ aksiyonlar: [gecerliAksiyon({ kod: 'injector_dogrula' })] }, olgular());
  assert.equal(sonuc.ok, false);
  assert.match(sonuc.sebep, /^bilinmeyen_kod/);
});

test('KAPI 1: ayni kod iki kez gelemez', () => {
  const sonuc = dogrula({ aksiyonlar: [gecerliAksiyon(), gecerliAksiyon()] }, olgular());
  assert.equal(sonuc.ok, false);
  assert.match(sonuc.sebep, /^yinelenen_kod/);
});

/* ─────────────── Kapı 2: SAYI (en kritik) ─────────────── */

test('KAPI 2: OLCULMEMIS yuzde TUM yaniti reddeder', () => {
  /* Urunun en pahali yalani bu: panelde hic olculmemis bir kiyas sayisi.
     Olgu paketinde 38 ve 52 var; 47 YOK. */
  const sonuc = dogrula({
    aksiyonlar: [gecerliAksiyon({ neden: 'Rakipleriniz %47 daha fazla anılıyor.' })],
  }, olgular());
  assert.equal(sonuc.ok, false);
  assert.match(sonuc.sebep, /^olculmemis_sayi/);
});

test('KAPI 2: uc metin alaninin UCU de taraniyor', () => {
  const o = olgular();
  for (const alan of ['baslik', 'neden', 'nasil']) {
    const sonuc = dogrula({ aksiyonlar: [gecerliAksiyon({ [alan]: 'Ortalama 913 tıklama kazanın' })] }, o);
    assert.equal(sonuc.ok, false, `${alan} alani taranmiyor`);
    assert.match(sonuc.sebep, /^olculmemis_sayi/, `${alan} alaninda sayi kapisi calismiyor`);
  }
});

test('KAPI 2: OLCULEN sayi serbest (kapi fazla dar degil)', () => {
  /* Kapinin yanlis POZITIFI de zararli: gercek olcumu yazamayan bir model
     surekli reddedilir ve dinamik katman hic gorunmez. */
  const sonuc = dogrula({
    aksiyonlar: [gecerliAksiyon({ neden: 'AI yanıtlarında %38 anılıyorsunuz, rakip ortalaması %52.' })],
  }, olgular());
  assert.equal(sonuc.ok, true, sonuc.sebep);
});

test('KAPI 2: kucuk sira sayilari serbest ("3 adım")', () => {
  const sonuc = dogrula({
    aksiyonlar: [gecerliAksiyon({ nasil: 'Şu 3 adımı uygulayın: yetki belgesi, süreç, bertaraf.' })],
  }, olgular());
  assert.equal(sonuc.ok, true, sonuc.sebep);
});

/* ─────────────── Kapı 3: SORGU ─────────────── */

test('KAPI 3: olculmemis sorgu hedef gosterilemez', () => {
  const sonuc = dogrula({
    aksiyonlar: [gecerliAksiyon({ hedefSorgular: ['ankara asbest sökümü'] })],
  }, olgular());
  assert.equal(sonuc.ok, false);
  assert.match(sonuc.sebep, /^olculmemis_sorgu/);
});

/* ─────────────── Şekil ve geri düşüş ─────────────── */

test('gecerli uretim KURALLI aksiyonla AYNI sekilde donuyor', () => {
  /* Panel ve `createActionKey` bu alanlari okuyor; eksik alan sessizce bos
     kart cizerdi. */
  const sonuc = dogrula({ aksiyonlar: [gecerliAksiyon()] }, olgular());
  assert.equal(sonuc.ok, true, sonuc.sebep);
  const a = sonuc.aksiyonlar[0];
  for (const alan of ['code', 'priority', 'title', 'why', 'how', 'targetQueries', 'suggestedSections', 'expectedImpact', 'effort']) {
    assert.ok(alan in a, `${alan} alani yok`);
  }
  assert.equal(a.source, 'llm');
  // ⚠️ Garanti vermeme sozu modele BIRAKILMIYOR, sabit metin.
  assert.match(a.expectedImpact, /garanti edilmez/);
  // ⚠️ suggestedSections kuralli katmandan geliyor, modelden degil.
  assert.deepEqual(a.suggestedSections, ['Hizmet kapsamı', 'SSS']);
});

test('gecersiz oncelik/eksik metin/fazla aksiyon reddediliyor', () => {
  const o = olgular();
  assert.equal(dogrula({ aksiyonlar: [gecerliAksiyon({ oncelik: 'acil' })] }, o).ok, false);
  assert.equal(dogrula({ aksiyonlar: [gecerliAksiyon({ nasil: '' })] }, o).ok, false);
  assert.equal(dogrula({ aksiyonlar: [gecerliAksiyon({ baslik: 'x'.repeat(200) })] }, o).ok, false);
  assert.equal(dogrula({ aksiyonlar: [] }, o).ok, false);
  assert.equal(dogrula(null, o).ok, false);
});

test('jsonAyikla kod blogu sarmalini soyuyor, bozuk JSON null donuyor', () => {
  assert.deepEqual(jsonAyikla('```json\n{"aksiyonlar":[]}\n```'), { aksiyonlar: [] });
  assert.deepEqual(jsonAyikla('Tabii, işte: {"aksiyonlar":[]} umarım yardımcı olur'), { aksiyonlar: [] });
  assert.equal(jsonAyikla('{bozuk'), null);
  assert.equal(jsonAyikla(''), null);
});

test('LLM hatasi/zaman asimi null donuyor, HATA FIRLATMIYOR', async () => {
  /* Panelin en gorunur karti bir saglayici kesintisinde bos kalmamali. */
  const patlayan = async () => { throw new Error('503'); };
  assert.equal(await dinamikAksiyonlar(olgular(), { generateFn: patlayan }), null);

  const asili = () => new Promise(() => {});
  assert.equal(await dinamikAksiyonlar(olgular(), { generateFn: asili, timeoutMs: 30 }), null);
});

test('bos yanit ve kapiya takilan yanit null donuyor', async () => {
  const bos = async () => ({ answer: '' });
  assert.equal(await dinamikAksiyonlar(olgular(), { generateFn: bos }), null);

  const uyduran = async () => ({
    answer: JSON.stringify({ aksiyonlar: [gecerliAksiyon({ neden: 'Rakipler %91 önde.' })] }),
  });
  assert.equal(await dinamikAksiyonlar(olgular(), { generateFn: uyduran }), null);
});

test('secilebilir aksiyon yoksa LLM HIC CAGRILMIYOR (bosuna maliyet)', async () => {
  let cagrildi = false;
  const izleyen = async () => { cagrildi = true; return { answer: '{}' }; };
  const bosOlgu = olgulariTopla({ tenant: {}, coaching: { actions: [] } });
  assert.equal(await dinamikAksiyonlar(bosOlgu, { generateFn: izleyen }), null);
  assert.equal(cagrildi, false, 'aksiyon yokken bile LLM cagrildi');
});

/* ─────────────── Önbellek anahtarı ─────────────── */

test('MALIYET KAPISI: kullanicinin duzenledigi alanlar anahtari DEGISTIRMIYOR', () => {
  /* ⚠️⚠️ `sektor` ve `marka` panelden serbestce degistirilebiliyor. Anahtara
     girselerdi bunlari arka arkaya duzenleyen biri her duzenlemede yeni bir
     ucretli LLM uretimi tetiklerdi. Deponun 08-14'te kapattigi sinif bu:
     "omur boyu 1 tarama hakki olan FREE hesap sinirsiz LLM uretimi
     tetikleyebiliyor" (bkz. services/boost/boostQuota.js). */
  const temel = {
    clientScore: 38, avgCompetitorScore: 52, aiKilitli: false,
    coaching: { failingQueries: [], reasons: [], actions: [{ code: 'sss_genislet', priority: 'medium' }] },
  };
  const a = olgulariTopla({ ...temel, tenant: { name: 'Lagant Yapı', businessType: 'asbest sökümü' } });
  const b = olgulariTopla({ ...temel, tenant: { name: 'Baska Ad', businessType: 'diş kliniği' } });

  assert.equal(olguOzeti(a), olguOzeti(b), 'kullanici duzenlemesi ucretli uretim tetikliyor');
  // ⚠️ Ama iki alan PROMPT'ta durmali: sektore ozgu metnin tek kaynagi onlar.
  assert.equal(a.sektor, 'asbest sökümü');
  assert.equal(b.sektor, 'diş kliniği');
});

test('TAMAMLAMA: modele soyleniyor ama anahtari DEGISTIRMIYOR', () => {
  /* ⚠️⚠️ Tamamlama ucu GERI ALINABILIR (`done` govdeden gelen bir boole).
     Anahtara koysaydik isaretleyip geri alan biri her tiklamada yeni bir
     ucretli uretim tetiklerdi: `sektor`/`marka` ile ayni delik. Modelin
     bilmesi metni iyilestiriyor, anahtari degistirmesi gerekmiyor. */
  const temel = {
    tenant: { name: 'X', businessType: 'y' },
    clientScore: 38, avgCompetitorScore: 52, aiKilitli: false,
    coaching: { failingQueries: [], reasons: [], actions: [{ code: 'sss_genislet', priority: 'medium' }] },
  };
  const bos = olgulariTopla({ ...temel, tamamlanan: [] });
  const dolu = olgulariTopla({ ...temel, tamamlanan: ['sss_genislet'] });

  assert.equal(olguOzeti(bos), olguOzeti(dolu), 'tamamlama anahtari degistiriyor -> ucretli uretim tetiklenir');
  assert.deepEqual(dolu.tamamlananAksiyonlar, ['sss_genislet'], 'tamamlama olgu paketinde yok, model goremez');
});

test('olguOzeti OLCUM degisince degisiyor, istek tekrarinda AYNI kaliyor', () => {
  /* Anahtar istekten turese her panel acilisi ucretli bir LLM cagrisi olurdu. */
  assert.equal(olguOzeti(olgular()), olguOzeti(olgular()));

  const degisen = olgulariTopla({
    tenant: { name: 'Lagant Yapı', businessType: 'asbest sökümü' },
    clientScore: 41,
    avgCompetitorScore: 52,
    aiKilitli: false,
    coaching: { failingQueries: [], reasons: [], actions: [] },
  });
  assert.notEqual(olguOzeti(olgular()), olguOzeti(degisen));
});

test('sayilariCikar binlik/ondalik ayraci normallestiriyor', () => {
  const k = sayilariCikar('%38 ve 1.250 ile 38,5');
  assert.ok(k.has('38'));
  assert.ok(k.has('1250'), 'binlik ayracli sayi sade haliyle de kabul edilmeli');
  assert.ok(k.has('385'));
});

test('izinliSayilar olgu paketini KOMPLE tariyor (alan alan degil)', () => {
  /* Yeni bir olgu alani eklendiginde bu fonksiyonu guncellemeyi unutmak,
     o alanin sayisini "uydurma" saydirip gecerli uretimleri reddettirirdi. */
  const kume = izinliSayilar({ derin: { ic: { sayi: 4242 } } });
  assert.ok(kume.has('4242'));
});
