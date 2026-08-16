/**
 * WordPress eklenti paketini KAYNAKTAN yeniden üretir.
 *
 * ⚠️⚠️ NEDEN VAR: `public/downloads/geo-saas-injector.zip` müşteriye servis
 *    edilen dosya (`controllers/edgeKeyController.js` oradan okuyor) ve bugüne
 *    kadar ELLE üretiliyordu. Elle üretilen paketin kaynakla ayrışması sessiz
 *    bir sınıf: depoda düzeltilmiş bir hata, müşterinin indirdiği ZIP'te
 *    durmaya devam eder ve belirtisi "sizde çalışıyor bende çalışmıyor" olur.
 *    Bu betik paketi kaynaktan kurar, `npm run test` içindeki parity nöbetçisi
 *    de ikisinin aynı kaldığını kolluyor.
 *
 * ⚠️ DIŞ BAĞIMLILIK YOK: sistemdeki `zip` komutu kullanılıyor (macOS ve Linux
 *    CI imajlarında var). Bir npm arşivleme kütüphanesi eklemek, üretimde hiç
 *    çalışmayan bir bağımlılığı prod ağacına sokardı.
 *
 * ⚠️ DETERMİNİSTİK OLMAYA ÇALIŞIYORUZ ama ZIP zaman damgası taşıyor; bu yüzden
 *    parity testi ZIP BAYTLARINI değil İÇERİK HASH'LERİNİ karşılaştırıyor
 *    (gerekçe test/wp-paket-parity.test.js içinde).
 *
 * Kullanım: npm run build:wp-plugin
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KAYNAK_DIZIN = path.join(KOK, 'wp-plugin', 'geo-saas-injector');
const CIKTI = path.join(KOK, 'public', 'downloads', 'geo-saas-injector.zip');

/** Pakete GİRECEK dosya desenleri. Beyaz liste: yanlışlıkla sır paketlenmesin. */
const IZIN_VERILEN = [/\.php$/, /^readme\.txt$/];

/** Pakete ASLA girmeyecekler. */
const YASAK = [/^\./, /\.zip$/, /\.log$/, /node_modules/, /\.env/];

function dosyalariTopla(dizin, onek = '') {
  const out = [];
  for (const ad of readdirSync(dizin).sort()) {
    const tam = path.join(dizin, ad);
    const goreli = onek ? `${onek}/${ad}` : ad;
    if (YASAK.some((re) => re.test(ad))) continue;

    if (statSync(tam).isDirectory()) {
      out.push(...dosyalariTopla(tam, goreli));
      continue;
    }
    if (!IZIN_VERILEN.some((re) => re.test(ad))) continue;
    out.push(goreli);
  }
  return out;
}

function main() {
  if (!existsSync(KAYNAK_DIZIN)) {
    console.error(`Eklenti kaynagi yok: ${KAYNAK_DIZIN}`);
    process.exit(1);
  }

  const dosyalar = dosyalariTopla(KAYNAK_DIZIN);
  if (!dosyalar.length) {
    console.error('Pakete girecek dosya bulunamadi.');
    process.exit(1);
  }

  mkdirSync(path.dirname(CIKTI), { recursive: true });
  if (existsSync(CIKTI)) rmSync(CIKTI);

  /* ZIP kokunde `geo-saas-injector/` klasoru OLMAK ZORUNDA: WordPress eklenti
     yukleyicisi arsivin icindeki KLASORU eklenti dizini olarak aciyor. Duz
     dosyalarla paketlersek eklenti `wp-content/plugins/` kokune saçilir. */
  const args = ['-r', '-q', '-X', CIKTI, ...dosyalar.map((f) => path.join('geo-saas-injector', f))];

  try {
    // ⚠️ shell:false (execFileSync varsayilani): dosya adlari kabuk yorumundan gecmiyor.
    execFileSync('zip', args, { cwd: path.dirname(KAYNAK_DIZIN), stdio: 'inherit' });
  } catch (err) {
    console.error('zip komutu calistirilamadi. Sistemde `zip` kurulu mu?');
    console.error(err?.message || err);
    process.exit(1);
  }

  const boyut = statSync(CIKTI).size;
  console.log(`Paket olusturuldu: ${path.relative(KOK, CIKTI)} (${(boyut / 1024).toFixed(1)} KB, ${dosyalar.length} dosya)`);
  for (const f of dosyalar) console.log(`  - geo-saas-injector/${f}`);
}

main();
