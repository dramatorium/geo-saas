/**
 * Proxy Enjeksiyon Prototipi (v0)
 *
 * Bir hedef siteyi çeker, GEO boost varlıklarını (JSON-LD + llms.txt) SUNUCU
 * TARAFINDA enjekte eder ve sunar. "Otomatik dağıtım"ın canlı doğrulaması: schema
 * artık sayfanın ham HTML'inde gömülü, AI botlarının göreceği şekilde.
 *
 *   npm run poc:proxy
 *     → http://localhost:4100/          boost edilmiş sayfa (schema enjekte)
 *     → http://localhost:4100/raw       orijinal sayfa (karşılaştırma için)
 *     → http://localhost:4100/llms.txt  üretilen llms.txt
 *
 * Hedef + işletme verisi config/proxy-poc.json içinden okunur.
 * ⚠️ Prototip arbitrary URL çeker (SSRF). Üretimde özel IP/DNS-rebinding
 *    engeli + robots.txt saygısı şarttır.
 */

import 'dotenv/config';
import express from 'express';
import axios from 'axios';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import boostEngine from '../services/boostEngine.js';
import { injectIntoHead } from '../services/boost/inject.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = path.join(__dirname, '..', 'config', 'proxy-poc.json');
const PORT = Number(process.env.PROXY_PORT) || 4100;

const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));
const business = cfg.business;

/** Hedef sayfanın HTML'ini çeker. */
async function fetchOrigin(url) {
  const res = await axios.get(url, {
    timeout: 10_000,
    maxRedirects: 5,
    responseType: 'text',
    validateStatus: (s) => s >= 200 && s < 400,
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; GEO-SaaS-Proxy/0.1)',
      Accept: 'text/html,application/xhtml+xml',
    },
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

const app = express();

// Üretilen llms.txt'i kök yoldan sun.
app.get('/llms.txt', (req, res) => {
  res.type('text/plain; charset=utf-8').send(boostEngine.generateLlmTxt(business));
});

// Orijinal sayfa (karşılaştırma).
app.get('/raw', async (req, res, next) => {
  try {
    res.type('html').send(await fetchOrigin(business.websiteUrl));
  } catch (err) {
    next(err);
  }
});

// Boost edilmiş sayfa: çek → enjekte et → sun.
app.get('/', async (req, res, next) => {
  try {
    const html = await fetchOrigin(business.websiteUrl);
    const { scriptBlock } = boostEngine.generateSemanticAssets(business);
    const llmsTxtUrl = `${req.protocol}://${req.get('host')}/llms.txt`;

    let injected = injectIntoHead(html, scriptBlock, { llmsTxtUrl });
    // Görüntü için: göreli URL'ler origin'e çözülsün.
    if (!/<base\s/i.test(injected)) {
      injected = injected.replace(/<head([^>]*)>/i, `<head$1>\n<base href="${business.websiteUrl}">`);
    }
    res.type('html').send(injected);
  } catch (err) {
    next(err);
  }
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  res.status(502).type('text').send(`Proxy hata: ${err.message}`);
});

app.listen(PORT, () => {
  /* eslint-disable no-console */
  console.log(`Proxy prototip → http://localhost:${PORT}/`);
  console.log(`   origin   : ${business.websiteUrl}`);
  console.log(`   karşılaştır: /raw  ·  llms.txt: /llms.txt`);
  /* eslint-enable no-console */
});
