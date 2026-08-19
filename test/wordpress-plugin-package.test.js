import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = path.join(ROOT, 'wp-plugin', 'geo-saas-injector');
const ZIP = path.join(ROOT, 'public', 'downloads', 'geo-saas-injector.zip');
const PREFIX = 'geo-saas-injector/';

function sourceFiles(dir = SOURCE, prefix = '') {
  const files = [];
  for (const name of readdirSync(dir).sort()) {
    if (name === '.DS_Store') continue;
    const absolute = path.join(dir, name);
    const relative = path.posix.join(prefix, name);
    if (statSync(absolute).isDirectory()) files.push(...sourceFiles(absolute, relative));
    else files.push(relative);
  }
  return files;
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

test('dağıtılan WordPress ZIP kaynak eklentiyle dosya-dosya aynıdır', () => {
  const expected = sourceFiles();
  const entries = execFileSync('unzip', ['-Z1', ZIP], { encoding: 'utf8' })
    .split(/\r?\n/)
    .filter((entry) => entry && !entry.endsWith('/'))
    .map((entry) => entry.startsWith(PREFIX) ? entry.slice(PREFIX.length) : entry)
    .sort();

  assert.deepEqual(entries, expected, 'paket içeriği kaynak eklentiyle drift etmemeli');
  for (const relative of expected) {
    const packaged = execFileSync('unzip', ['-p', ZIP, `${PREFIX}${relative}`]);
    const source = readFileSync(path.join(SOURCE, relative));
    assert.equal(sha256(packaged), sha256(source), `${relative} paket içinde güncel değil`);
  }
});

test('eklenti header sürümü ile readme Stable tag aynıdır', () => {
  const plugin = readFileSync(path.join(SOURCE, 'geo-saas-injector.php'), 'utf8');
  const readme = readFileSync(path.join(SOURCE, 'readme.txt'), 'utf8');
  const version = plugin.match(/^\s*\* Version:\s*([^\s]+)\s*$/m)?.[1];
  const stable = readme.match(/^Stable tag:\s*([^\s]+)\s*$/m)?.[1];
  assert.ok(version, 'plugin Version header gerekli');
  assert.equal(stable, version, 'readme Stable tag plugin sürümüyle aynı olmalı');
});

test('⚠️⚠️ GEO_SAAS_VERSION sabiti de header ile aynı (SUNUCUYA GİDEN kopya)', () => {
  /* Sürüm ÜÇ yerde: `Version:` başlığı, `readme.txt` `Stable tag` ve
     `GEO_SAAS_VERSION` sabiti. Üstteki nöbetçi yalnız İLK İKİSİNİ
     karşılaştırıyordu ve üçüncüsü 2026-08-19'da ayrışık ölçüldü
     (başlık 1.14.1, sabit 1.14.0).

     ⚠️⚠️ AYRIŞAN KOPYA, SESSİZ OLANI. Sabit yalnız yerel bir etiket değil:
        `class-okami-connector-manifest.php` onu makbuzda `plugin.version`
        olarak gönderiyor, sunucu `WordPressInstallation.pluginVersion`
        kolonuna yazıyor. Yani sunucu, her müşterinin bir eski sürüm
        çalıştırdığını sanıyordu ve sürüme bakan her teşhis yanılıyordu.
        Ekranda hiçbir hata yok, çünkü ortada hata yok: yalnız yanlış sayı. */
  const plugin = readFileSync(path.join(SOURCE, 'geo-saas-injector.php'), 'utf8');
  const version = plugin.match(/^\s*\* Version:\s*([^\s]+)\s*$/m)?.[1];
  const sabit = plugin.match(/define\('GEO_SAAS_VERSION',\s*'([^']+)'\)/)?.[1];
  assert.ok(sabit, 'GEO_SAAS_VERSION sabiti bulunamadı');
  assert.equal(sabit, version, 'GEO_SAAS_VERSION header sürümüyle aynı olmalı (sunucuya bu gidiyor)');
});

test('readme changelog GÜNCEL sürümü anlatıyor', () => {
  /* Sürüm başlığı ve `Stable tag` yükseltilip changelog'a bölüm eklenmeyince,
     müşteri WordPress'te "güncelleme var" görüyor ama neyin değiştiğini
     okuyamıyor. 2026-08-19'da ölçüldü: başlık ve Stable tag 1.14.1, en yeni
     changelog kaydı 1.14.0. Atlanan sürüm, teslim yolunu tümüyle açan iki
     düzeltmeyi taşıyordu; yani anlatılmayan şey en çok anlatılması gereken
     şeydi. Sürüm yükseltmek ile değişikliği yazmak aynı işin iki yarısı. */
  const plugin = readFileSync(path.join(SOURCE, 'geo-saas-injector.php'), 'utf8');
  const readme = readFileSync(path.join(SOURCE, 'readme.txt'), 'utf8');
  const version = plugin.match(/^\s*\* Version:\s*([^\s]+)\s*$/m)?.[1];
  assert.ok(version, 'plugin Version header gerekli');
  assert.match(
    readme, new RegExp(`^= ${version.replace(/\./g, '\\.')} =$`, 'm'),
    `readme changelog'unda "= ${version} =" bölümü yok; sürüm yükseltildi ama ne değiştiği yazılmadı`,
  );
});

test('makbuz sürüm yedeği elle yazılmış bir SÜRÜM DEĞİL', () => {
  /* Yedek olarak sabit bir sürüm yazmak DÖRDÜNCÜ kopya üretir: sabit
     güncellenince yedek eskir ve sunucuya yanlış sürüm bildirir, üstelik
     hangisinin doğru olduğu sunucudan anlaşılamaz. Sunucu boş dizeyi `null`a
     çeviriyor (`services/wordpress/connector.js` `optionalVersion`), yani boş
     yedek "bilinmiyor" demek: yanlış sayı bildirmekten iyi. */
  const manifest = readFileSync(
    path.join(SOURCE, 'includes/connector-v2/class-okami-connector-manifest.php'), 'utf8',
  );
  const yedek = manifest.match(/defined\('GEO_SAAS_VERSION'\)\s*\?\s*GEO_SAAS_VERSION\s*:\s*'([^']*)'/)?.[1];
  assert.notEqual(yedek, undefined, 'makbuzdaki sürüm yedeği bulunamadı');
  assert.equal(yedek, '', `yedek elle yazılmış sürüm taşıyor ('${yedek}'), eskiyip yalan söyler`);
});

/* ─── Aşağıdaki üç kontrol `test/wp-paket-parity.test.js`ten TAŞINDI (08-16
   birleştirmesi). O dosya bu testin neredeyse birebir ikiziydi; iki paketleme
   betiği tek betiğe indirilince ikinci test de gereksiz kaldı ve silindi.
   Silinirken KAYBOLMASINI istemediğimiz üç kontrol buraya alındı. ─── */

test('ZIP kökünde eklenti KLASÖRÜ var (WordPress yükleyicisi klasör bekler)', () => {
  const entries = execFileSync('unzip', ['-Z1', ZIP], { encoding: 'utf8' })
    .split(/\r?\n/)
    .filter(Boolean);
  assert.ok(entries.length > 0, 'ZIP boş');
  for (const entry of entries) {
    assert.ok(
      entry.startsWith(PREFIX),
      `ZIP kökünde klasörsüz girdi var: ${entry}. WordPress bunu plugins/ köküne saçar.`
    );
  }
});

test('PAKETTE SIR YOK', () => {
  const listing = execFileSync('unzip', ['-Z1', ZIP], { encoding: 'utf8' });
  assert.ok(!/\.env|\.pem|\.key|id_rsa/.test(listing), `pakette sır dosyası var:\n${listing}`);

  for (const relative of sourceFiles()) {
    const content = readFileSync(path.join(SOURCE, relative), 'utf8');
    assert.ok(!/sk-[A-Za-z0-9]{20,}/.test(content), `${relative} içinde API anahtarı kalıbı var`);
    assert.ok(!/AIza[0-9A-Za-z_-]{30,}/.test(content), `${relative} içinde Google anahtarı kalıbı var`);
  }
});

test('Studio yüzeyi PAKETE GİRMİŞ (yeni connector uçları müşteriye ulaşıyor)', () => {
  const listing = execFileSync('unzip', ['-Z1', ZIP], { encoding: 'utf8' });
  assert.match(
    listing,
    /geo-saas-injector\/includes\//,
    'eklenti includes/ dizini pakete girmemiş; connector uçları müşteride çalışmaz'
  );
});
