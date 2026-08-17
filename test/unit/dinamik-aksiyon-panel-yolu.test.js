/**
 * Dinamik aksiyonların PANEL YOLU: kimlik kalıcılığı + bekleme tavanı.
 *
 * ⚠️⚠️ İKİ SESSİZ REGRESYON BURADA KOLLANIYOR:
 *    1) Metin LLM'e geçtiği için aksiyon kimliği METİNDEN türeyemez. Türerse
 *       her üretimde anahtar değişir ve kullanıcının işaretlediği "yapıldı"
 *       her taramada silinir. Hiçbir şey hata vermez, sadece ilerleme kaybolur.
 *    2) Panel bir metin üretimini BEKLEYEMEZ. Yarış tavanı kalkarsa bu ekran
 *       115-323 ms'lik diğer 16 ucun yanında saniyelerce asılı kalır.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  createActionKey,
  eskiAksiyonAnahtari,
  resolveDinamikAksiyonlar,
  __resetAksiyonCache,
} from '../../controllers/insightsController.js';

test('KIMLIK: ayni kod, TAMAMEN FARKLI metin -> AYNI anahtar', () => {
  /* LLM her uretimde baska cumle kuruyor. Anahtar metne bagli kalsaydi
     kullanicinin "yapildi" isareti her taramada silinirdi. */
  const a = {
    code: 'niyet_icerik_blogu',
    title: 'Asbest söküm sayfasına yetki bölümü ekle',
    how: 'Bakanlık belgesi ve süreç adımlarını yazın.',
    targetQueries: ['istanbul asbest sökümü firması'],
  };
  const b = {
    code: 'niyet_icerik_blogu',
    title: 'Hizmet sayfasını arama niyetine göre yeniden kurgula',
    how: 'Tamamen baska bir metin, baska hedefler.',
    targetQueries: ['asbest raporu nasıl alınır'],
  };
  assert.equal(createActionKey(a), createActionKey(b));
});

test('KIMLIK: farkli kod -> farkli anahtar', () => {
  const temel = { title: 'ayni', how: 'ayni', targetQueries: [] };
  assert.notEqual(
    createActionKey({ ...temel, code: 'niyet_icerik_blogu' }),
    createActionKey({ ...temel, code: 'sss_genislet' }),
  );
});

test('KIMLIK: anahtar 16 haneli HEX kaliyor (tamamlama ucu bunu bekliyor)', () => {
  /* `ACTION_KEY_RE = /^[a-f0-9]{16}$/` ve `updateActionProgress` o kapidan
     geciyor. Kodu duz anahtar yapmak o ucu 400'e dusururdu. */
  assert.match(createActionKey({ code: 'niyet_icerik_blogu' }), /^[a-f0-9]{16}$/);
  assert.match(createActionKey({ title: 'kodsuz', how: 'eski kayit' }), /^[a-f0-9]{16}$/);
});

test('KIMLIK: kodsuz aksiyon ESKI metin hash yoluna dusuyor', () => {
  /* Yayindaki `ActionProgress` satirlari eski anahtarla yazilmis; o yol
     kapanirsa mevcut musterilerin tum ilerlemesi kopar. */
  const eski = { title: 'SSS bölümünü genişlet', how: 'FAQPage ekleyin', targetQueries: [] };
  assert.equal(createActionKey(eski), eskiAksiyonAnahtari(eski));
});

test('KIMLIK: kod eklenince anahtar DEGISIYOR (gecis koprusu bu yuzden sart)', () => {
  /* Bu testin amaci degisimi onaylamak degil, GORUNUR kilmak: anahtar
     degistigi icin `attachActionProgress` eski anahtari da aramak zorunda.
     O kopru silinirse yayindaki her "yapildi" isareti sifirlanir. */
  const metin = { title: 'SSS bölümünü genişlet', how: 'FAQPage ekleyin', targetQueries: [] };
  assert.notEqual(createActionKey({ ...metin, code: 'sss_genislet' }), eskiAksiyonAnahtari(metin));
});

test('BEKLEME TAVANI: uretim yavassa null donuyor, panel kuralliya dusuyor', async () => {
  __resetAksiyonCache();
  const asili = () => new Promise(() => {});
  const t0 = Date.now();
  const sonuc = await resolveDinamikAksiyonlar({}, 'anahtar-yavas', { uretFn: asili, timeoutMs: 40 });
  assert.equal(sonuc, null);
  assert.ok(Date.now() - t0 < 1000, 'panel uretimi bekledi');
});

test('BEKLEME TAVANI: uretim hatasi PATLAMIYOR, null donuyor', async () => {
  __resetAksiyonCache();
  const patlayan = async () => { throw new Error('saglayici 503'); };
  assert.equal(await resolveDinamikAksiyonlar({}, 'anahtar-hata', { uretFn: patlayan }), null);
});

test('ONBELLEK: zaman asimindan SONRA tamamlanan uretim bir sonraki istege yetisiyor', async () => {
  /* ⚠️ Bu davranis kasitli: yaris kaybedilse bile `pending` iptal EDILMIYOR.
     Iptal etseydik her istek yeniden uretim tetikler ve dinamik liste HIC
     gorunmezdi (her istek 2,5 sn'de vazgecip kuralliya duserdi). */
  __resetAksiyonCache();
  let cagri = 0;
  const yavas = () => {
    cagri += 1;
    return new Promise((r) => { setTimeout(() => r([{ code: 'sss_genislet' }]), 30); });
  };

  const ilk = await resolveDinamikAksiyonlar({}, 'anahtar-gec', { uretFn: yavas, timeoutMs: 5 });
  assert.equal(ilk, null, 'ilk istek beklememeli');

  await new Promise((r) => { setTimeout(r, 60); });

  const ikinci = await resolveDinamikAksiyonlar({}, 'anahtar-gec', { uretFn: yavas, timeoutMs: 5 });
  assert.deepEqual(ikinci, [{ code: 'sss_genislet' }], 'ikinci istek onbellekten gelmeliydi');
  assert.equal(cagri, 1, 'onbellek varken yeniden uretildi (her acilis ucretli cagri olurdu)');
});

test('ONBELLEK: bos/null uretim onbellege YAZILMIYOR', async () => {
  /* Bos sonucu onbellege yazmak, gecici bir saglayici hatasini 24 saat
     boyunca kalici hale getirirdi. */
  __resetAksiyonCache();
  let cagri = 0;
  const bosDonen = async () => { cagri += 1; return null; };
  await resolveDinamikAksiyonlar({}, 'anahtar-bos', { uretFn: bosDonen });
  await resolveDinamikAksiyonlar({}, 'anahtar-bos', { uretFn: bosDonen });
  assert.equal(cagri, 2, 'bos sonuc onbellege yazilmis');
});
