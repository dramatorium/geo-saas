/* ═══════════ TASARIM REFERANSI YERİNDE DURUYOR MU ═══════════
 *
 * 2026-10-04 kullanıcı isteği birebir: "referansları kenara bi yere kaydet ki
 * yanlış bir şey tasarlama sürekli onlara bak sadece".
 *
 * ⚠️⚠️ REFERANS `docs/` ALTINDA, `brain/` ALTINDA DEĞİL. `brain/` bu depoda
 *    BİLEREK izlenmiyor (untracked) ve 2026-08-21'de ölçüldü: `.gitignore`daki
 *    planlama dokümanlarının HEPSİ bu çalışma kopyasında kaybolmuştu ve
 *    kaybolduklarını hiçbir şey fark etmemişti. Kodla birlikte gezmesi gereken
 *    her şey İZLENEN tarafa yazılır.
 *
 * ⚠️ BU NÖBETÇİ TASARIMI ÖLÇMÜYOR, REFERANSIN VARLIĞINI ölçüyor. Panel
 *    yeniden tasarımı sürerken bu dosyanın silinmesi ya da bölümlerinin
 *    boşalması, "neye bakarak tasarlıyoruz" sorusunu cevapsız bırakır.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const YOL = 'docs/referans/panel-tasarim/README.md';

test('⚠️⚠️ panel tasarım referansı İZLENEN tarafta duruyor', () => {
  assert.ok(existsSync(path.join(KOK, YOL)),
    `${YOL} yok. Panel yeniden tasarımının tek doğru kaynağı o dosya; silinirse `
    + 'hangi düzene göre çalışıldığı kayboluyor.');
});

test('⚠️ referans BEŞ GÖRSELİN hepsini tarif ediyor', () => {
  const s = readFileSync(path.join(KOK, YOL), 'utf8');
  for (const ad of ['01-cuzdan-detay', '02-sihirbaz', '03-onay-sohbet', '04-mobil-uclu', '05-mobil-uclu-yakin']) {
    assert.match(s, new RegExp(ad), `${ad} referansta geçmiyor`);
  }
});

test('⚠️⚠️ üç masaüstü kalıbı ve mobil bölümü YAZILI', () => {
  const s = readFileSync(path.join(KOK, YOL), 'utf8');
  /* Her biri bir SAYFA KALIBI; biri boşalırsa o kalıpta "referansta ne vardı"
     sorusu cevapsız kalır ve tasarım uydurmaya döner. */
  for (const bolum of [
    'MASAÜSTÜ KABUK',
    'SAYFA KALIBI 1 — DETAY',
    'SAYFA KALIBI 2 — SİHİRBAZ',
    'SAYFA KALIBI 3 — ONAY + SOHBET',
    'MOBİL',
    'ORTAK KURALLAR',
  ]) {
    assert.match(s, new RegExp(bolum.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
      `referansta "${bolum}" bölümü yok`);
  }
});

test('⚠️ RENK KURALI yazılı (kullanıcı "renkler değil layout" dedi)', () => {
  const s = readFileSync(path.join(KOK, YOL), 'utf8');
  assert.match(s, /renk paleti\s*\*\*bizim\*\*|renkler değil/i,
    'renk kuralı yazılı değil: referansın rengini kopyalama riski açık kalır');
  assert.match(s, /2b6a3a/i, 'panel vurgu rengi referansta anılmıyor');
});

test('⚠️ görsellerin HENÜZ EKLENMEDİĞİ açıkça yazılı', () => {
  /* Dosya görselleri tarif ediyor ama onlar henüz yok. Bunu yazmamak, okuyanın
     var sanıp aramasına yol açar; bu depoda "olmayan şeyi varmış gibi
     göstermeme" kuralı var. */
  const s = readFileSync(path.join(KOK, YOL), 'utf8');
  const gorselVar = ['01-cuzdan-detay.png', '04-mobil-uclu.png']
    .every((f) => existsSync(path.join(KOK, 'docs/referans/panel-tasarim', f)));
  if (gorselVar) {
    assert.ok(!/GÖRSELLER HENÜZ EKLENMEDİ/.test(s),
      'görseller eklenmiş ama referans hâlâ "eklenmedi" diyor: not güncellenmeli');
  } else {
    assert.match(s, /GÖRSELLER HENÜZ EKLENMEDİ/,
      'görseller yok ama referans bunu söylemiyor: okuyan var sanıp arar');
  }
});
