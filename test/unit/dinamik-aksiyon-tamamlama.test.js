/**
 * "Yapıldı" işaretinin yazma yolu + tamamlanmış işin listedeki yeri.
 *
 * ⚠️⚠️ BU DOSYA BİR REGRESYONUN ÜZERİNE YAZILDI. Aksiyon kimliği metinden koda
 *    taşınırken `code` alanı İKİ yerde düşüyordu (panelin `actionPayload`ı ve
 *    sunucunun `sanitizeActionPayload`ı). Sonuç: `updateActionProgress`
 *    anahtarı gövdeden yeniden hesaplarken metin hash'ine düşüyor, adresteki
 *    kod hash'iyle eşleşmiyor ve İLK işaretlemede 400 atıyordu. Yani "yapıldı"
 *    düğmesi HİÇBİR yeni aksiyonda çalışmazdı ve hiçbir test kırılmıyordu.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  attachActionProgress,
  createActionKey,
  eskiAksiyonAnahtari,
} from '../../controllers/insightsController.js';

const controllerSrc = fs.readFileSync(new URL('../../controllers/insightsController.js', import.meta.url), 'utf8');
/* ⚠️ 08-19: `actionPayload` `panel/03-tenant.js`ten `panel/06-veri.js`e TAŞINDI.
   O parçanın tamamı ölü `renderTenant` zinciriydi ve dosya silindi; taşınan
   iki yardımcıdan biri bu. Yol düzeltilmeseydi test dosyayı bulamayıp
   ENOENT ile düşerdi (iddiası değil, okuduğu yer eskimişti). */
const panelSrc = fs.readFileSync(new URL('../../panel/06-veri.js', import.meta.url), 'utf8');

/** `sanitizeActionPayload`ın gövdesi (dışa açık değil, sözleşmesi metinden okunuyor). */
function sanitizeGovdesi() {
  const bas = controllerSrc.indexOf('function sanitizeActionPayload');
  assert.ok(bas > 0, 'sanitizeActionPayload bulunamadi');
  return controllerSrc.slice(bas, controllerSrc.indexOf('\n}', bas));
}

test('YAZMA YOLU: sunucu tarafi `code` alanini KORUYOR', () => {
  /* Bu dönen nesne doğrudan `createActionKey`e giriyor. `code` düşerse anahtar
     metin hash'ine döner ve adresteki kod hash'iyle eşleşmez. */
  assert.match(
    sanitizeGovdesi(),
    /code:\s*cleanText\(source\.code/,
    'sanitizeActionPayload `code` alanini dusuruyor; ilk isaretlemede 400 doner',
  );
});

test('YAZMA YOLU: panel `code` alanini GONDERIYOR', () => {
  const bas = panelSrc.indexOf('function actionPayload');
  assert.ok(bas > 0, 'actionPayload bulunamadi');
  const govde = panelSrc.slice(bas, panelSrc.indexOf('\n}', bas));
  assert.match(govde, /code:\s*action\.code/, 'panel `code` gondermiyor; sunucu anahtari yeniden hesaplayamaz');
});

test('YAZMA YOLU: gonderilen govdeden hesaplanan anahtar ADRESTEKIYLE ayni', () => {
  /* `updateActionProgress` tam bu karsilastirmayi yapiyor:
       expectedKey !== actionKey && !existing  ->  400 */
  const sunucudanGelen = {
    code: 'niyet_icerik_blogu',
    title: 'Asbest söküm sayfasına yetki bölümü ekle',
    why: 'Marka-nötr sorgularda kayıp var.',
    how: 'Bakanlık belgesi ve süreç adımlarını yazın.',
    targetQueries: ['istanbul asbest sökümü firması'],
    suggestedSections: ['Hizmet kapsamı'],
    priority: 'high',
    effort: 'medium',
    expectedImpact: 'garanti edilmez',
  };
  const adresteki = createActionKey(sunucudanGelen);

  // Panelin gonderdigi govde (actionPayload ile ayni alan kumesi).
  const govde = {
    code: sunucudanGelen.code,
    title: sunucudanGelen.title,
    priority: sunucudanGelen.priority,
    effort: sunucudanGelen.effort,
    expectedImpact: sunucudanGelen.expectedImpact,
    why: sunucudanGelen.why,
    how: sunucudanGelen.how,
    targetQueries: sunucudanGelen.targetQueries,
    suggestedSections: sunucudanGelen.suggestedSections,
  };
  assert.equal(createActionKey(govde), adresteki, 'anahtar eslesmiyor -> uc 400 atar');
});

test('YAZMA YOLU: `code` DUSERSE anahtar eslesmiyor (regresyon gorunur kaliyor)', () => {
  /* Testin bos olmadigini gosteren dal: kod olmadan anahtar farkli cikiyor. */
  const tam = { code: 'sss_genislet', title: 'SSS genişlet', how: 'FAQPage ekleyin', targetQueries: [] };
  const kodsuz = { title: tam.title, how: tam.how, targetQueries: [] };
  assert.notEqual(createActionKey(kodsuz), createActionKey(tam));
});

test('SIRALAMA: tamamlanan is SUNUCUDA sona atiliyor (DAVRANIS)', () => {
  /* ⚠️ Sirayi artik model belirliyor ve model neyin yapildigini bilmiyor.
     Genel Bakis karti panelde ayrica siraliyor ama Gorev Listesi (#visTasks)
     siralamiyor; garanti tek yerden, sunucudan gelmeli.
     ⚠️⚠️ BU TEST METNE DEGIL DAVRANISA BAKIYOR. Ilk yazdigim surumu kaynakta
        `actions.sort(` ariyordu ve siralamayi `if (false)` ile kapattigimda
        HIC KIRILMADI: nobetci kendi iddiasini tasimiyordu. */
  const bitmis = { code: 'sss_genislet', title: 'Biten iş', how: 'x', targetQueries: [] };
  const acik = { code: 'niyet_icerik_blogu', priority: 'low', title: 'Açık iş', how: 'y', targetQueries: [] };

  // Model bitmis isi BASA koydu.
  const coaching = { actions: [{ ...bitmis, priority: 'high' }, acik] };
  const kayitlar = [{
    id: 'r1',
    actionKey: createActionKey(bitmis),
    completedAt: new Date('2026-08-16T10:00:00.000Z'),
    completedScore: 40,
  }];

  const sonuc = attachActionProgress(coaching, kayitlar, []);
  assert.equal(sonuc.actions.length, 2);
  assert.equal(sonuc.actions[0].code, 'niyet_icerik_blogu', 'biten is hala basta');
  assert.equal(sonuc.actions[0].done, false);
  assert.equal(sonuc.actions[1].code, 'sss_genislet');
  assert.equal(sonuc.actions[1].done, true);
});

test('SIRALAMA: acik isler kendi aralarinda ONCELIGE gore', () => {
  const coaching = {
    actions: [
      { code: 'ikinci_olcum', priority: 'low', title: 'Düşük', how: 'a', targetQueries: [] },
      { code: 'niyet_icerik_blogu', priority: 'high', title: 'Yüksek', how: 'b', targetQueries: [] },
    ],
  };
  const sonuc = attachActionProgress(coaching, [], []);
  assert.equal(sonuc.actions[0].priority, 'high');
});

test('ESKI ANAHTAR KOPRUSU: yayindaki "yapildi" isareti korunuyor', () => {
  /* ⚠️⚠️ Kimlik metinden koda tasindi; yayindaki `ActionProgress` satirlari
     ESKI anahtarla yazilmis. Kopru olmadan dagitimdan sonraki ilk acilista
     herkesin ilerlemesi sifirlanirdi. */
  const kuralli = { code: 'sss_genislet', title: 'SSS bölümünü genişlet', how: 'FAQPage ekleyin', targetQueries: [] };
  const eskiAnahtar = eskiAksiyonAnahtari(kuralli);

  // Model metni tamamen degistirdi, ama kod ayni.
  const llmSurumu = { code: 'sss_genislet', title: 'Bambaşka bir başlık', how: 'Bambaşka adımlar', targetQueries: [] };
  const kayitlar = [{ id: 'r1', actionKey: eskiAnahtar, completedAt: new Date('2026-08-10T10:00:00.000Z') }];

  const sonuc = attachActionProgress(
    { actions: [llmSurumu] },
    kayitlar,
    [],
    new Map([['sss_genislet', eskiAnahtar]]),
  );
  assert.equal(sonuc.actions[0].done, true, 'eski anahtar aranmiyor; yayindaki ilerleme kayboldu');
  // ⚠️ Ayni kayit "tamamlananlar" gecmisinde YINELENMEMELI.
  assert.equal(sonuc.completedActions.length, 0);
});

test('SIRALAMA: panelin Gorev Listesi sunucu sirasina GUVENIYOR', () => {
  /* Bu test panelin kendi siralamasini EKLEMESINI istemiyor; sunucu sirasinin
     dogru olmasi gerektigini KILITLIYOR. Panel tarafi degisirse burasi da
     gozden gecirilmeli. */
  const veriSrc = fs.readFileSync(new URL('../../panel/06-veri.js', import.meta.url), 'utf8');
  const bas = veriSrc.indexOf("root.querySelector('#visTasks')");
  assert.ok(bas > 0, '#visTasks bloku bulunamadi');
  const blok = veriSrc.slice(bas, bas + 700);
  assert.ok(!/acts\.sort\(/.test(blok), 'Gorev Listesi artik kendi siraliyor; sunucu siralamasi tek kaynak olmali');
});
