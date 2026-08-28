/**
 * LANDING'İN ÜCRETSİZ KART ADI — TEK KAYNAK.
 *
 * ⚠️⚠️ NEDEN VAR (2026-08-28 ölçümü). Ücretsiz kartın adı iki kez değişti:
 *    "Ücretsiz" → "Deneme" → "Test et". Her seferinde landing güncellendi ama
 *    ADI TEKRARLAYAN diğer yüzeyler geride kaldı; son turda `public/llms.txt`,
 *    `public/llms-full.txt` ve `panel/02-hesap.js` → `PLAN_ADI.FREE` hâlâ
 *    "Deneme" diyordu. Üstelik panelin yanındaki yorum "landing'deki ücretsiz
 *    kartla birebir aynı" iddiasında bulunuyordu, yani kod ile not da
 *    çelişiyordu.
 *
 * ⚠️ AD REGEX'LE OKUNUYOR, `import` İLE DEĞİL: `lib/paketler.ts` bir TypeScript
 *    modülü ve kök test süiti (`node --test`) TypeScript derleyicisi
 *    çalıştırmıyor. Metinden okumak burada doğru olan; kırılganlığı
 *    `assert.ok(ad)` ile açıkça yakalanıyor (desen eskirse test kırmızı verir,
 *    sessizce boş dize dönmez).
 *
 * ⚠️ KART SIRASI ANLAMLI: dizideki İLK paket ₺0 olan ücretsiz kart
 *    (`ayl: 0`). Sıra değişirse burası da değişmeli.
 */
import { readFileSync } from 'node:fs';

let _onbellek = null;

/** `landing/src/lib/paketler.ts` → `PAKETLER[0].ad` */
export function ucretsizKartAdi() {
  if (_onbellek !== null) return _onbellek;
  const kaynak = readFileSync(new URL('../../landing/src/lib/paketler.ts', import.meta.url), 'utf8');
  const govde = kaynak.slice(kaynak.indexOf('export const PAKETLER = ['));
  const eslesme = govde.match(/\n\s*ad:\s*"([^"]+)"/);
  if (!eslesme) {
    throw new Error(
      'landing/src/lib/paketler.ts icinde ilk kartin `ad` alani bulunamadi. '
      + 'Dosya bicimi degistiyse bu yardimciyi da guncelle.',
    );
  }
  /* ⚠️ İlk `ayl` alanının 0 olduğu DOĞRULANIYOR: bir gün kart sırası değişip
     ilk sıraya ücretli bir paket gelirse bu yardımcı sessizce yanlış adı
     döndürürdü. */
  const ilkFiyat = govde.match(/\n\s*ayl:\s*(-?\d+)/);
  if (!ilkFiyat || Number(ilkFiyat[1]) !== 0) {
    throw new Error(
      'PAKETLER dizisinin ilk karti artik ucretsiz (ayl: 0) degil. '
      + 'Ucretsiz kartin adini okuyan her nobetci gozden gecirilmeli.',
    );
  }
  _onbellek = eslesme[1];
  return _onbellek;
}
