/**
 * GEO Görünürlük Deneyi — önce/sonra ölçüm harness'ı.
 *
 * Boost'un (JSON-LD + llms.txt deploy'u) AI motorlarında anılma/atıf oranını
 * artırıp artırmadığını ölçer. DONDURULMUŞ bir sorgu setini sabit motorlarda
 * (varsayılan: ChatGPT/OpenAI — güvenilir + Gemini kotasından bağımsız)
 * çalıştırır, etiketli snapshot kaydeder, followup'ta önce/sonra kıyaslar.
 *
 * Kullanım:
 *   node scripts/experiment.js baseline <tenant-url-parça>     # "önce" değeri
 *   node scripts/experiment.js followup <tenant-url-parça>     # "sonra" + kıyas
 *
 * Çıktı: experiments/<slug>/{queries.json, baseline.json, followup.json}
 */

import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import prisma from '../services/db/prisma.js';
import { runBrandScan } from '../services/citation/engines/index.js';
import openaiEngine from '../services/citation/engines/openai.js';

const RUNS_PER_QUERY = 3; // stokastikliği ortalamak için

// İlk baseline'da dondurulan varsayılan sorgu setleri (kategori + niyet + marka).
const DEFAULT_QUERIES = {
  lagantyapi: [
    'en iyi Rize boyacı öner',
    'Rize duvar kağıdı ustası öner',
    'Rize dekorasyon firması öner',
    'Lagant Yapı yorumları nasıl',
  ],
  karanfilcicekcilik: [
    'en iyi Rize çiçekçi öner',
    'Rize aynı gün çiçek teslimatı yapan yer öner',
    'Rize çiçek siparişi nereden verebilirim',
    'Karanfil Çiçekçilik güvenilir mi',
  ],
};

function slugOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, '').split('.')[0]; } catch { return String(url); }
}
function domainOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return String(url); }
}
function pct(x) { return `${(x * 100).toFixed(0)}%`; }

function frozenQueries(slug, dir) {
  const qf = path.join(dir, 'queries.json');
  if (fs.existsSync(qf)) return JSON.parse(fs.readFileSync(qf, 'utf8'));
  const q = DEFAULT_QUERIES[slug] || [`en iyi ${slug} öner`];
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(qf, JSON.stringify(q, null, 2));
  return q;
}

async function runSnapshot(tenant, queries) {
  const brand = {
    name: tenant.name,
    domain: domainOf(tenant.url),
    aliases: [tenant.name, String(tenant.name).split(' ')[0]],
    competitors: [],
  };
  const engines = [openaiEngine].filter((e) => e.isAvailable());
  if (!engines.length) throw new Error('OpenAI motoru kullanılamıyor (OPENAI_API_KEY?)');

  const { runs, byEngine } = await runBrandScan({ brand, queries, runsPerQuery: RUNS_PER_QUERY, engines });

  const perQuery = queries.map((q) => {
    const qr = runs.filter((r) => r.query === q);
    const tot = qr.length;
    return {
      query: q,
      totalRuns: tot,
      mentionRate: tot ? qr.filter((r) => r.mentioned).length / tot : 0,
      citeRate: tot ? qr.filter((r) => r.cited).length / tot : 0,
    };
  });
  const total = runs.length;
  return {
    engines: engines.map((e) => e.id),
    runsPerQuery: RUNS_PER_QUERY,
    perQuery,
    summary: {
      overall: {
        mentionRate: total ? runs.filter((r) => r.mentioned).length / total : 0,
        citeRate: total ? runs.filter((r) => r.cited).length / total : 0,
        totalRuns: total,
      },
      byEngine: Object.fromEntries(
        Object.entries(byEngine).map(([k, v]) => [
          k,
          { mentionRate: v.mentionRate, citeRate: v.citationRate, score: v.score, totalRuns: v.totalRuns, error: v.error || null },
        ])
      ),
    },
  };
}

async function main() {
  const [label, needle] = process.argv.slice(2);
  if (!label || !needle) {
    console.log('kullanım: node scripts/experiment.js <baseline|followup> <tenant-url-parça>');
    process.exit(1);
  }
  const tenant = await prisma.tenant.findFirst({ where: { url: { contains: needle } } });
  if (!tenant) throw new Error(`tenant bulunamadı: ${needle}`);

  const slug = slugOf(tenant.url);
  const dir = path.join('experiments', slug);
  const queries = frozenQueries(slug, dir);
  console.log(`[deney] ${tenant.name} | ${label} | ${queries.length} sorgu × ${RUNS_PER_QUERY} tur | motor: openai`);

  const snap = await runSnapshot(tenant, queries);
  const record = { tenant: { id: tenant.id, name: tenant.name, url: tenant.url }, label, timestamp: new Date().toISOString(), queries, ...snap };
  fs.writeFileSync(path.join(dir, `${label}.json`), JSON.stringify(record, null, 2));

  console.log(`\nkaydedildi: experiments/${slug}/${label}.json`);
  console.log(`ÖZET: anılma ${pct(snap.summary.overall.mentionRate)} | atıf ${pct(snap.summary.overall.citeRate)} (${snap.summary.overall.totalRuns} tur)`);
  snap.perQuery.forEach((q) => console.log(`  - "${q.query}": anılma ${pct(q.mentionRate)} | atıf ${pct(q.citeRate)}`));

  const baseFile = path.join(dir, 'baseline.json');
  if (label !== 'baseline' && fs.existsSync(baseFile)) {
    const base = JSON.parse(fs.readFileSync(baseFile, 'utf8'));
    const dM = snap.summary.overall.mentionRate - base.summary.overall.mentionRate;
    const dC = snap.summary.overall.citeRate - base.summary.overall.citeRate;
    console.log('\n=== ÖNCE vs SONRA ===');
    console.log(`anılma: ${pct(base.summary.overall.mentionRate)} -> ${pct(snap.summary.overall.mentionRate)}  (Δ ${dM >= 0 ? '+' : ''}${pct(dM)})`);
    console.log(`atıf:   ${pct(base.summary.overall.citeRate)} -> ${pct(snap.summary.overall.citeRate)}  (Δ ${dC >= 0 ? '+' : ''}${pct(dC)})`);
  }
  await prisma.$disconnect();
}

main().catch((e) => { console.error('HATA:', e.message); process.exit(1); });
