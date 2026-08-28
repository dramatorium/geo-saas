/**
 * YEDEK DOĞRULAMA BETİKLERİNİN DAVRANIŞI (metin taraması DEĞİL, ÇALIŞTIRMA).
 *
 * ⚠️⚠️ NEDEN VAR (2026-08-28). `test/ops-betik-guvenligi.test.js` bu betikleri
 *    METİN olarak tarıyor ve doğru şeyleri arıyor (bayraklar, glob, saklama
 *    değişkeni). Ama bir sınıf hatayı yapısal olarak GÖREMİYOR: betiğin
 *    ÇALIŞTIĞINDA ne yaptığını. Tam o boşlukta iki kusur duruyordu:
 *
 *      `gzip -dc dosya | head -N | grep -q DESEN`   +   `set -o pipefail`
 *
 *    `grep -q` eşleşince ERKEN ÇIKIYOR, `head` boruyu kapatıyor, `gzip`
 *    SIGPIPE ile ölüyor (141) ve `pipefail` onu pipeline durumu yapıyor.
 *    ÖLÇÜLDÜ (aynı makine, aynı komut):
 *      500 satırlık dosya    -> exit 0     (boru arabelleği yetiyor)
 *      20.000 satırlık dosya -> exit 141
 *    Yani kontrol KÜÇÜK ÖRNEKLE denenince "çalışıyor" görünüyor, ÜRETİM
 *    BOYUTUNDA daima kırmızı. Bu testin boyut seçmesi tesadüf değil: küçük bir
 *    fixture bu hatayı yeniden kaçırırdı.
 *
 *    Sonuçları ters yönlerdeydi:
 *      · `verify-backup.sh`  : geçerli yedekte bile HER GECE sahte KRİTİK alarm
 *      · `restore-drill.sh`  : "dolu hedefe yükleme" ZORUNLU kapısı kalıcı
 *                              olarak devre dışı, tatbikat yine "OK" diyor
 *    İkincisi 2026-08-22'de KATASTROFİK diye kapatılan bulgunun yeniden
 *    açılmasıydı: elde doğrulanmış restore değil, doğrulanmış başka bir şey.
 *
 * ⚠️ BU TEST BETİKLERİ TAM OLARAK ÇALIŞTIRMIYOR (docker, psql, VPS gerekir).
 *    Çalıştırdığı şey, betiklerden ÇIKARILAN kabuk deseninin kendisi: dump
 *    başlığı okuma ve `--clean` imzası arama. Kusur da tam oradaydı.
 *
 * ⚠️ FAIL-CLOSED KORUNUYOR: bozuk/eksik dosyada desen hâlâ eşleşmemeli.
 *    "Taşmayı sustur" ile "kontrolü kaldır" arasındaki fark bu iddiada.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const KOK = new URL('..', import.meta.url).pathname;

/** Yorumları atar: iddialar yalnız GERÇEK kabuk kodu üzerinde kurulsun. */
function kaynak(metin) {
  return metin.replace(/^\s*#.*$/gm, '');
}

/**
 * Üretim boyutunda sahte bir pg_dump üretir.
 * ⚠️ SATIR SAYISI ÖNEMLİ: boru arabelleğinden (64 KB) büyük olmalı, yoksa
 *    `gzip` `head` kapanmadan bitiriyor ve SIGPIPE hiç oluşmuyor. Bu testin
 *    yakalamak istediği hata tam olarak o eşiğin üstünde ortaya çıkıyor.
 */
function sahteDump({ temizBayrakli = true, gecerli = true } = {}) {
  const satirlar = [];
  if (gecerli) satirlar.push('-- PostgreSQL database dump');
  if (temizBayrakli) satirlar.push('DROP TABLE IF EXISTS public."User";');
  for (let i = 0; i < 20000; i += 1) {
    satirlar.push(`-- dolgu satiri ${i} ${'.'.repeat(60)}`);
  }
  return gzipSync(Buffer.from(`${satirlar.join('\n')}\n`));
}

/** Bir kabuk parçasını `set -uo pipefail` altında koşturup çıkış kodunu döndürür. */
function kabukKodu(govde, cwd) {
  try {
    execFileSync('bash', ['-c', `set -uo pipefail\n${govde}`], { cwd, stdio: 'pipe' });
    return 0;
  } catch (err) {
    return typeof err.status === 'number' ? err.status : -1;
  }
}

function geciciDizin() {
  return mkdtempSync(path.join(tmpdir(), 'okami-yedek-'));
}

test('⚠️⚠️ dump başlığı okuma ÜRETİM BOYUTUNDA da 0 dönüyor (pipefail tuzağı kapalı)', () => {
  const dizin = geciciDizin();
  try {
    writeFileSync(path.join(dizin, 'dump.sql.gz'), sahteDump());

    /* Betiğin BUGÜNKÜ deseni. Kırılırsa burası kırmızı verir. */
    const yeni = kabukKodu(
      'ust="$(gzip -dc dump.sql.gz 2>/dev/null | head -80)"\n'
      + 'printf "%s" "$ust" | grep -q "PostgreSQL database dump"',
      dizin,
    );
    assert.equal(yeni, 0, 'geçerli bir yedek "başlık yok" sayılıyor; her gece sahte KRİTİK alarm gider');

    /* ESKİ desen: bu testin neyi yakaladığını gösteren ölçüm. */
    const eski = kabukKodu(
      'gzip -dc dump.sql.gz 2>/dev/null | head -80 | grep -q "PostgreSQL database dump"',
      dizin,
    );
    assert.equal(eski, 141, 'eski desen artık 141 vermiyor; bu testin dayanağı değişmiş, gerekçeyi gözden geçir');
  } finally {
    rmSync(dizin, { recursive: true, force: true });
  }
});

test('⚠️⚠️ `--clean` imzası ÜRETİM BOYUTUNDA da bulunuyor (zorunlu kapı gerçekten kuruluyor)', () => {
  const dizin = geciciDizin();
  try {
    writeFileSync(path.join(dizin, 'dump.sql.gz'), sahteDump({ temizBayrakli: true }));
    const kod = kabukKodu(
      'ust="$(gzip -dc dump.sql.gz 2>/dev/null | head -200)"\n'
      + 'printf "%s" "$ust" | grep -qiE "^(DROP (TABLE|SCHEMA)|ALTER TABLE .* DROP CONSTRAINT)"',
      dizin,
    );
    assert.equal(
      kod,
      0,
      '`temiz_dump` 0 kalıyor: "dolu hedefe yükleme" ZORUNLU kapısı devre dışı ve tatbikat yine "OK" der',
    );
  } finally {
    rmSync(dizin, { recursive: true, force: true });
  }
});

test('⚠️ FAIL-CLOSED: bozuk ve `--clean`siz dosyalar hâlâ eşleşmiyor', () => {
  const dizin = geciciDizin();
  try {
    /* (a) gzip olarak bozuk */
    writeFileSync(path.join(dizin, 'bozuk.gz'), Buffer.concat([gzipSync(Buffer.from('cop\n')), Buffer.from('artik')]));
    const bozuk = kabukKodu(
      'ust="$(gzip -dc bozuk.gz 2>/dev/null | head -80)"\n'
      + 'printf "%s" "$ust" | grep -q "PostgreSQL database dump"',
      dizin,
    );
    assert.notEqual(bozuk, 0, 'bozuk dosya "geçerli dump" sayıldı; kontrol taşmayı susturmakla kalmayıp körelmiş');

    /* (b) geçerli gzip ama pg_dump başlığı yok */
    writeFileSync(path.join(dizin, 'yabanci.sql.gz'), sahteDump({ gecerli: false, temizBayrakli: false }));
    const yabanci = kabukKodu(
      'ust="$(gzip -dc yabanci.sql.gz 2>/dev/null | head -80)"\n'
      + 'printf "%s" "$ust" | grep -q "PostgreSQL database dump"',
      dizin,
    );
    assert.notEqual(yabanci, 0, 'pg_dump başlığı taşımayan dosya geçerli sayıldı');

    /* (c) `--clean` bayrağı olmayan dump: eski biçim uyarısı yolu ayakta kalmalı */
    writeFileSync(path.join(dizin, 'eski.sql.gz'), sahteDump({ temizBayrakli: false }));
    const eskiBicim = kabukKodu(
      'ust="$(gzip -dc eski.sql.gz 2>/dev/null | head -200)"\n'
      + 'printf "%s" "$ust" | grep -qiE "^(DROP (TABLE|SCHEMA)|ALTER TABLE .* DROP CONSTRAINT)"',
      dizin,
    );
    assert.notEqual(eskiBicim, 0, '`--clean`siz dump "temiz" sayıldı; eski biçim uyarısı ölür');
  } finally {
    rmSync(dizin, { recursive: true, force: true });
  }
});

test('⚠️⚠️ betikler `| head -N | grep` kalıbına GERİ DÖNMEMİŞ', () => {
  /* Davranış testleri deseni kopyalıyor; bu test desenin BETİKTE de aynı
     olduğunu kolluyor. İkisi olmadan biri sessizce ayrışır. */
  for (const dosya of ['scripts/ops/verify-backup.sh', 'scripts/ops/restore-drill.sh']) {
    const kod = kaynak(readFileSync(path.join(KOK, dosya), 'utf8'));
    assert.doesNotMatch(
      kod,
      /\|\s*head\s+-\d+\s*\|\s*grep/,
      `${dosya}: `
      + '`... | head -N | grep ...` kalıbı geri gelmiş. `set -o pipefail` altında bu, '
      + 'üretim boyutundaki her dosyada 141 döndürür ve kontrolü sessizce tersine çevirir.',
    );
  }
});

test('⚠️ predeploy dump günlük yedek globuna DÜŞMÜYOR (iki deploy yolunda da)', () => {
  /* ⚠️ Bu kural `deploy-local.sh`te (CI yolu) 08-22'de kurulmuştu ama
     `deploy.sh`e (operatör menüsü, `geo.sh` seçenek 1) 08-28'e kadar hiç
     uğramamıştı. Tazelik alarmı predeploy dosyasını seçtiği için günlük yedek
     cron'u haftalarca ölü kalsa bile hiç çalmıyordu. */
  for (const dosya of ['deploy.sh', 'scripts/ops/deploy-local.sh']) {
    const kod = kaynak(readFileSync(path.join(KOK, dosya), 'utf8'));
    if (!/predeploy/.test(kod)) continue;
    assert.doesNotMatch(
      kod,
      /backups\/geosaas-db-predeploy-/,
      `${dosya}: predeploy dump'ı günlük yedek globuna (\`geosaas-db-*.sql.gz*\`) düşen bir adla yazıyor; `
      + 'tazelik alarmı onu seçer ve günlük yedek cron ölse bile hiç çalmaz',
    );
    assert.match(
      kod,
      /backups\/predeploy/,
      `${dosya}: predeploy dump'ı AYRI dizine yazılmıyor`,
    );
    assert.match(
      kod,
      /pg_dump --clean --if-exists/,
      `${dosya}: geri alma dump'ı \`--clean --if-exists\` taşımıyor; dolu hedefe yüklenemez`,
    );
    assert.match(
      kod,
      /GEO_BACKUP_KEEP_DAYS/,
      `${dosya}: saklama süresi sabit yazılmış; \`backup-db.sh\`teki ortak değişkenle çelişir`,
    );
  }
});
