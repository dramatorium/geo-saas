/**
 * Citation Engine — v0 Prototip Çalıştırıcı
 *
 * config/citation-poc.json içindeki marka + Türkçe sorguları okur, her sorguyu
 * Gemini'ye N kez sorar, marka görünürlüğünü tespit eder ve özet tablo basar.
 *
 *   npm run poc:citation
 *
 * Gereken: .env içinde GEMINI_API_KEY (aistudio.google.com → Get API key).
 * Bu bir DOĞRULAMA prototipidir: DB yok, UI yok, zamanlayıcı yok.
 */

import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import { runQuery } from '../services/citation/gemini.js';
import { detectBrand } from '../services/citation/detect.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = path.join(__dirname, '..', 'config', 'citation-poc.json');

/** Yüzde (tam sayı) yardımcı. */
function pct(part, total) {
  return total ? Math.round((part / total) * 100) : 0;
}

/** Belirtilen ms kadar bekler (ücretsiz katman dakika-limitini aşmamak için). */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));
  const { brand, queries = [], runsPerQuery = 3, delayMs = 3500 } = cfg;

  console.log(`\nGEO Atıf Takibi — v0 (Gemini, ${runsPerQuery} çalıştırma/sorgu)`);
  console.log(`Marka: ${brand.name}  (${brand.domain || 'domain yok'})\n`);

  const rows = [];
  const competitorTally = {};

  for (const query of queries) {
    let cited = 0;
    let mentioned = 0;
    const comps = new Set();

    for (let i = 0; i < runsPerQuery; i += 1) {
      try {
        const { answer, sources } = await runQuery(query, { locale: 'tr' });
        const r = detectBrand({ answer, sources, brand });
        if (r.cited) cited += 1;
        if (r.mentioned) mentioned += 1;
        r.competitorsFound.forEach((c) => {
          comps.add(c);
          competitorTally[c] = (competitorTally[c] || 0) + 1;
        });
      } catch (err) {
        const status = err.response?.status ? `HTTP ${err.response.status} ` : '';
        console.error(`  ! "${query}" — çalıştırma ${i + 1} hata: ${status}${err.message}`);
      }
      await sleep(delayMs); // çağrılar arası nefes payı
    }

    rows.push({ query, cited, mentioned, runs: runsPerQuery, comps: [...comps] });
  }

  for (const r of rows) {
    console.log(`• ${r.query}`);
    console.log(
      `    atıf ${r.cited}/${r.runs}  ·  anılma ${r.mentioned}/${r.runs}` +
      `  ·  rakipler: ${r.comps.join(', ') || '—'}`
    );
  }

  const totalCited = rows.reduce((a, r) => a + r.cited, 0);
  const totalMentioned = rows.reduce((a, r) => a + r.mentioned, 0);
  const totalRuns = rows.reduce((a, r) => a + r.runs, 0);

  console.log(`\nGenel: atıf %${pct(totalCited, totalRuns)} · anılma %${pct(totalMentioned, totalRuns)}`);

  const topComp = Object.entries(competitorTally).sort((a, b) => b[1] - a[1]);
  if (topComp.length) {
    console.log(`Rakip görünürlüğü: ${topComp.map(([c, n]) => `${c} (${n})`).join(', ')}`);
  }
  console.log('');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
