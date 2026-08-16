/**
 * KAYNAK ↔ ZIP PARITY: müşteriye servis edilen paket, depodaki kaynakla AYNI mı?
 *
 * ⚠️⚠️ KORUDUĞU SESSİZ SINIF: `public/downloads/geo-saas-injector.zip` müşteriye
 *    indirtilen dosya (`controllers/edgeKeyController.js` oradan okuyor) ve
 *    bugüne kadar ELLE üretiliyordu. Kaynakta düzeltilen bir hata pakete
 *    girmezse belirti "bizde çalışıyor sizde çalışmıyor" olur ve hiçbir test,
 *    hiçbir lint bunu görmez: iki dosya da yerinde durur, ikisi de geçerlidir,
 *    yalnız AYNI DEĞİLDİR.
 *
 * ⚠️⚠️ NEDEN BAYT KARŞILAŞTIRMASI DEĞİL: ZIP biçimi dosya zaman damgası
 *    taşıyor. İki koşuda üretilen arşivler İÇERİK olarak aynı ama BAYT olarak
 *    farklıdır; bayt karşılaştıran bir nöbetçi her koşuda kırmızı yanar ve ilk
 *    haftasında devre dışı bırakılır. Bu yüzden ZIP'in İÇİNDEKİ her dosyanın
 *    sha256'sı, diskteki kaynağın sha256'sıyla karşılaştırılıyor.
 *
 * ⚠️ `unzip` yoksa test ATLANMIYOR, AÇIKÇA raporlanıyor: sessiz atlama, parity
 *    hiç denetlenmediği hâlde "yeşil" görünmesine yol açardı.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KAYNAK = path.join(ROOT, 'wp-plugin', 'geo-saas-injector');
const ZIP = path.join(ROOT, 'public', 'downloads', 'geo-saas-injector.zip');

const sha = (buf) => createHash('sha256').update(buf).digest('hex');

/** Pakete girmesi beklenen kaynak dosyalar (build betiğiyle aynı kural). */
function kaynakDosyalar(dizin = KAYNAK, onek = '') {
  const out = [];
  for (const ad of readdirSync(dizin).sort()) {
    if (/^\./.test(ad) || /\.zip$/.test(ad)) continue;
    const tam = path.join(dizin, ad);
    const goreli = onek ? `${onek}/${ad}` : ad;
    if (statSync(tam).isDirectory()) {
      out.push(...kaynakDosyalar(tam, goreli));
      continue;
    }
    if (!/\.php$/.test(ad) && ad !== 'readme.txt') continue;
    out.push(goreli);
  }
  return out;
}

function unzipVarMi() {
  try {
    execFileSync('unzip', ['-v'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

test('servis edilen ZIP depoda var', () => {
  assert.ok(existsSync(ZIP), 'public/downloads/geo-saas-injector.zip yok; npm run build:wp-plugin koşun');
});

test('ZIP kökünde eklenti KLASÖRÜ var (WordPress yükleyicisi klasör bekler)', () => {
  if (!unzipVarMi()) {
    assert.fail('`unzip` bulunamadı; parity DENETLENEMEDİ (sessizce atlanmıyor).');
  }
  const liste = execFileSync('unzip', ['-Z1', ZIP], { encoding: 'utf8' }).trim().split('\n');
  assert.ok(liste.length > 0, 'ZIP boş');
  for (const girdi of liste) {
    assert.ok(
      girdi.startsWith('geo-saas-injector/'),
      `ZIP kökünde klasörsüz girdi var: ${girdi}. WordPress bunu plugins/ köküne saçar.`
    );
  }
});

test('ZIP İÇERİĞİ kaynakla BİREBİR aynı (hash karşılaştırması)', () => {
  if (!unzipVarMi()) {
    assert.fail('`unzip` bulunamadı; parity DENETLENEMEDİ.');
  }

  const beklenen = kaynakDosyalar();
  assert.ok(beklenen.length >= 3, `kaynak dosya sayısı beklenenden az: ${beklenen.join(', ')}`);

  const zipListesi = execFileSync('unzip', ['-Z1', ZIP], { encoding: 'utf8' })
    .trim()
    .split('\n')
    .filter((g) => !g.endsWith('/'))
    .map((g) => g.replace(/^geo-saas-injector\//, ''))
    .sort();

  assert.deepEqual(
    zipListesi,
    beklenen.slice().sort(),
    'ZIP içeriği ile kaynak dosya listesi ayrışmış; npm run build:wp-plugin koşun'
  );

  for (const goreli of beklenen) {
    const diskteki = readFileSync(path.join(KAYNAK, goreli));
    const paketteki = execFileSync('unzip', ['-p', ZIP, `geo-saas-injector/${goreli}`], {
      maxBuffer: 16 * 1024 * 1024,
    });
    assert.equal(
      sha(paketteki),
      sha(diskteki),
      `${goreli} pakette KAYNAKTAN FARKLI. npm run build:wp-plugin koşun.`
    );
  }
});

test('PAKETTE SIR YOK', () => {
  if (!unzipVarMi()) {
    assert.fail('`unzip` bulunamadı; denetlenemedi.');
  }
  const liste = execFileSync('unzip', ['-Z1', ZIP], { encoding: 'utf8' });
  // .env, anahtar dosyası, gizli dosya paketlenmemeli.
  assert.ok(!/\.env|\.pem|\.key|id_rsa/.test(liste), `pakette sır dosyası var:\n${liste}`);

  // İçerikte gerçek bir anahtar kalıbı olmamalı.
  for (const goreli of kaynakDosyalar()) {
    const icerik = readFileSync(path.join(KAYNAK, goreli), 'utf8');
    assert.ok(!/sk-[A-Za-z0-9]{20,}/.test(icerik), `${goreli} içinde API anahtarı kalıbı var`);
    assert.ok(!/AIza[0-9A-Za-z_-]{30,}/.test(icerik), `${goreli} içinde Google anahtarı kalıbı var`);
  }
});

test('ZIP sürümü ana dosyadaki sürümle aynı', () => {
  if (!unzipVarMi()) {
    assert.fail('`unzip` bulunamadı; denetlenemedi.');
  }
  const kaynakSurum = readFileSync(path.join(KAYNAK, 'geo-saas-injector.php'), 'utf8')
    .match(/Version:\s*([0-9.]+)/)?.[1];
  const paketSurum = execFileSync('unzip', ['-p', ZIP, 'geo-saas-injector/geo-saas-injector.php'], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  }).match(/Version:\s*([0-9.]+)/)?.[1];

  assert.ok(kaynakSurum, 'kaynakta sürüm okunamadı');
  assert.equal(paketSurum, kaynakSurum, 'paketteki sürüm kaynaktan farklı');
});

test('Studio dosyası PAKETE GİRMİŞ (yeni yüzey müşteriye ulaşıyor)', () => {
  if (!unzipVarMi()) {
    assert.fail('`unzip` bulunamadı; denetlenemedi.');
  }
  const liste = execFileSync('unzip', ['-Z1', ZIP], { encoding: 'utf8' });
  assert.match(liste, /geo-saas-injector\/includes\/okami-studio\.php/,
    'Studio yüzeyi pakete girmemiş; müşteri connector uçlarını göremez');
});
