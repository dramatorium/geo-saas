import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { aiErisiminiDenetle } from '../services/geo/aiErisimi.js';
import { parseRobotsAiAccess } from '../services/seo/robotsAudit.js';

/**
 * AI ERİŞİM DENETİMİ (denetim ucunun yeni bloğu).
 *
 * ⚠️⚠️ NEDEN VAR (2026-09-10). Denetim yalnız SAYFANIN İÇİNİ ölçüyordu.
 *    `robotsAudit.js` AI botlarının engellenip engellenmediğini ölçebiliyordu
 *    ama public denetim ucu onu HİÇ ÇAĞIRMIYORDU — bu depoda tekrar eden
 *    "kod pakette var ama çağrılmıyor" sınıfı. Sonuç: robots.txt'te GPTBot'u
 *    engelleyen bir site 90 puan alıp "hazırsın" cevabı alabiliyordu.
 *
 * ⚠️ ÇEKME ENJEKTE EDİLİYOR: testler ağsız koşuyor.
 */

/** Sahte çekici: yol -> {status, data}. Tanımsız yol 404 sayılıyor. */
function sahteGet(harita) {
  return async (url) => {
    const yol = new URL(url).pathname;
    const k = harita[yol];
    if (k === undefined) return { status: 404, data: '' };
    if (k instanceof Error) throw k;
    return typeof k === 'string' ? { status: 200, data: k } : k;
  };
}

describe('kritik engel', () => {
  test('GPTBot engelliyse `engel` seviyesinde bulgu üretiyor', async () => {
    const r = await aiErisiminiDenetle('https://ornek.com', {
      fetchFn: sahteGet({ '/robots.txt': 'User-agent: GPTBot\nDisallow: /\n' }),
    });
    assert.equal(r.aiEngeli.sorunVar, true, 'engel görülmedi');
    assert.ok(r.aiEngeli.kritikEngelSayisi >= 1);
    const engel = r.bulgular.find((b) => b.seviye === 'engel');
    assert.ok(engel, 'engel seviyesinde bulgu yok');
    assert.match(engel.mesaj, /GPTBot/);
    assert.ok(r.recommendations.length > 0, 'düzeltme önerisi yok');
  });

  test('joker blok (`User-agent: *  Disallow: /`) da yakalanıyor', async () => {
    const r = await aiErisiminiDenetle('https://ornek.com', {
      fetchFn: sahteGet({ '/robots.txt': 'User-agent: *\nDisallow: /\n' }),
    });
    assert.equal(r.aiEngeli.sorunVar, true);
    assert.ok(r.aiEngeli.engellenen.some((b) => b.joker), 'joker üzerinden engel işaretlenmemiş');
  });

  test('engel yoksa `engel` seviyesinde bulgu YOK', async () => {
    const r = await aiErisiminiDenetle('https://ornek.com', {
      fetchFn: sahteGet({ '/robots.txt': 'User-agent: *\nAllow: /\n', '/llms.txt': 'Okami', '/sitemap.xml': '<urlset/>' }),
    });
    assert.equal(r.aiEngeli.sorunVar, false);
    assert.equal(r.bulgular.filter((b) => b.seviye === 'engel').length, 0);
  });
});

describe('ölçemedik ile sorun yok ayrımı', () => {
  test('robots okunamazsa "sorun yok" DENMİYOR', async () => {
    /* ⚠️ Bu ayrım ürünün ana kuralı: ölçemediğimiz şeyi olumlu ilan etmek,
       müşteriye var olmayan bir güvence vermek olurdu. */
    const r = await aiErisiminiDenetle('https://ornek.com', {
      fetchFn: sahteGet({ '/robots.txt': new Error('ag hatasi') }),
    });
    assert.equal(r.robotsBulundu, null, 'okunamayan robots `false` (yani yok) sayılmış');
    assert.equal(r.aiEngeli.olculebildi, false);
    assert.equal(r.source, 'kismi');
    assert.ok(r.bulgular.some((b) => /okunamadı/.test(b.mesaj)));
  });

  test('robots gerçekten yoksa bu AÇIKÇA "yok, açık" deniyor', async () => {
    const r = await aiErisiminiDenetle('https://ornek.com', { fetchFn: sahteGet({}) });
    assert.equal(r.robotsBulundu, false);
    assert.equal(r.aiEngeli.olculebildi, true);
    assert.ok(r.bulgular.some((b) => /tüm botlara açık/.test(b.mesaj)));
  });
});

describe('yardımcı dosyalar', () => {
  test('llms.txt ve sitemap yoksa `uyari`, `engel` değil', async () => {
    const r = await aiErisiminiDenetle('https://ornek.com', {
      fetchFn: sahteGet({ '/robots.txt': 'User-agent: *\nAllow: /\n' }),
    });
    const uyarilar = r.bulgular.filter((b) => b.seviye === 'uyari').map((b) => b.mesaj).join(' ');
    assert.match(uyarilar, /llms\.txt yok/);
    assert.match(uyarilar, /sitemap\.xml yok/);
    assert.equal(r.bulgular.filter((b) => b.seviye === 'engel').length, 0,
      'eksik yardımcı dosya engel sayılmış: aşırı sert');
  });

  test('var olan llms.txt boyutuyla raporlanıyor', async () => {
    const r = await aiErisiminiDenetle('https://ornek.com', {
      fetchFn: sahteGet({ '/robots.txt': 'User-agent: *\nAllow: /\n', '/llms.txt': '# Okami\nAI SEO' }),
    });
    assert.equal(r.llmsTxt.var, true);
    assert.ok(r.llmsTxt.boyut > 0);
  });
});

describe('kaynak paylaşımı', () => {
  test('çözümleyici KOPYALANMADI, `robotsAudit`ten geliyor', () => {
    /* İki kopya ilk düzeltmede ayrı düşerdi; erişim modülü kendi robots
       ayrıştırıcısını yazmamalı. */
    const kaynak = readFileSync('services/geo/aiErisimi.js', 'utf8');
    assert.match(kaynak, /from '\.\.\/seo\/robotsAudit\.js'/, 'robots denetimi içeri alınmamış');
    assert.ok(!/User-agent/i.test(kaynak.replace(/\/\*[\s\S]*?\*\//g, '')),
      'erişim modülü kendi robots ayrıştırıcısını yazmış: ikinci kaynak');
    /* Ayrıştırıcının kendisi hâlâ saf ve tek yerde. */
    const r = parseRobotsAiAccess('User-agent: ClaudeBot\nDisallow: /\n');
    assert.equal(r.hasIssue, true);
  });

  test('denetim ucu erişim bloğunu GERÇEKTEN çağırıyor', () => {
    /* Bu depoda tekrar eden hata sınıfı: modül var, çağrılmıyor. */
    const kontrolcu = readFileSync('controllers/geoController.js', 'utf8');
    assert.match(kontrolcu, /aiErisiminiDenetle\(websiteUrl\)/, 'erişim denetimi çağrılmıyor');
    assert.match(kontrolcu, /\n\s*erisim,\n/, 'erişim bloğu yanıta konmamış');
  });
});
