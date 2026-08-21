/**
 * OPS BETİKLERİ — denetimde bulunan üç kusurun nöbetçisi.
 *
 * ⚠️⚠️ Bu üç bulgu 2026-08-21 karşıt incelemesinde çıktı ve üçü de "kod
 *    çalışıyor gibi görünüyor ama yanlış anda yanlış şey yapıyor" sınıfından.
 *    Kabuk betikleri süitte çalıştırılamıyor (üretime dokunuyorlar), o yüzden
 *    burada KORUMANIN VARLIĞI sınanıyor; davranış gerekçeleri betiklerin
 *    içinde yazılı.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(KOK, p), 'utf8');

/* ═══════ Bulgu 1: eş zamanlı tatbikat sahte KRİTİK alarm üretiyordu ═══════ */

test('⚠️⚠️ restore-drill: koşan tatbikat varken ÖLDÜRMÜYOR', () => {
  /* Konteyner adı SABİT ve betik başlarken koşulsuz `docker rm -f` yapıyordu.
     Haftalık cron ile elle çalıştırma çakışırsa koşan tatbikatın konteyneri
     ORTASINDA ölüyor, `psql` patlıyor ve yedek SAPASAĞLAMKEN kritik alarm
     gidiyordu. Sahte kritik alarm, alarm sistemine güveni öldürür. */
  const s = oku('scripts/ops/restore-drill.sh');
  const i = s.indexOf('docker ps --filter');
  const j = s.indexOf('docker rm -f "$KAP"', s.indexOf('─── 3)'));
  assert.ok(i > 0, 'çakışma kontrolü yok: eş zamanlı tatbikat birbirini öldürür');
  assert.ok(i < j, 'çakışma kontrolü `docker rm -f`ten SONRA: koruma işe yaramaz');
  assert.match(s.slice(i, i + 400), /keep=1/,
    'çakışmada `keep` ayarlanmıyor: trap ÖTEKİNİN konteynerini siler');
  assert.match(s.slice(i, i + 400), /exit 0/,
    'çakışmada başarısızlıkla çıkılıyor: bu bir arıza değil, atlanacak bir tur');
});

test('⚠️ restore-drill üretim veritabanına HİÇ dokunmuyor', () => {
  /* Tatbikatın tek güvencesi bu: `docker compose` üzerinden üretim postgres'ine
     komut gönderen bir satır olsaydı tatbikat, felaket senaryosunun kendisi
     olurdu. */
  const kod = oku('scripts/ops/restore-drill.sh')
    .split('\n').filter((l) => !l.trimStart().startsWith('#')).join('\n');
  assert.doesNotMatch(kod, /docker\s+compose/,
    'restore-drill `docker compose` kullanıyor: üretim postgres\'ine dokunma riski');
});

/* ═══════ Bulgu 2: üretime yazan yol `eval`den geçiyordu ═══════ */

test('⚠️⚠️ bootstrap: üretime yükleme `eval`den GEÇMİYOR', () => {
  /* Üretime veri yazan tek yer orası; `eval` üzerinden geçen bir yol, tırnak
     kırılmasıyla bambaşka bir komuta dönüşebilir. Daha sık yaşanacak hâli:
     içinde apostrof olan bir yol, tam da FELAKET ANINDA komutu bozar. */
  const s = oku('scripts/ops/bootstrap-new-host.sh');
  const bas = s.indexOf('üretime yükleniyor');
  assert.ok(bas > 0, 'üretime yükleme adımı bulunamadı');
  const blok = s.slice(bas, s.indexOf('─── 7)'));
  assert.doesNotMatch(blok, /calistir\s+"[^"]*psql/,
    'üretime yükleme hâlâ `calistir` (eval) üzerinden geçiyor');
  assert.match(blok, /gzip -dc "\$dump"/, 'dump yolu çift tırnakla geçirilmiyor');
});

test('⚠️ bootstrap: dump yolunda kabuk metakarakteri reddediliyor', () => {
  const s = oku('scripts/ops/bootstrap-new-host.sh');
  assert.match(s, /kabuk metakarakteri/,
    'dump yolu doğrulanmıyor: apostrof içeren yol kurtarma sırasında betiği bozar');
});

/* ═══════ Bulgu 3: sağlık kontrolünde fail-open ═══════ */

test('⚠️⚠️ deploy sağlık kontrolü sayısal olmayan boyutta FAIL-OPEN değil', () => {
  /* Önceki hâl `[ ... -lt ... ] 2>/dev/null` idi: sayısal olmayan değerde `[`
     hata veriyor, yönlendirme onu gizliyor, koşul false oluyor ve kontrol
     SESSİZCE GEÇİYORDU. Doğrulayamadığımız şeyi "sağlıklı" saymak, kontrolü
     hiç koymamaktan beter: yanlış güven veriyor. */
  const s = oku('scripts/ops/deploy-local.sh');
  const bas = s.indexOf('size_download');
  const blok = s.slice(bas, bas + 900);
  assert.match(blok, /\*\[!0-9\]\*/,
    'sayısal olmayan boyut reddedilmiyor: kontrol sessizce geçebilir');
  assert.doesNotMatch(blok, /-lt 100000 \] 2>\/dev\/null/,
    'hata gizleyen yönlendirme geri gelmiş: fail-open');
});
