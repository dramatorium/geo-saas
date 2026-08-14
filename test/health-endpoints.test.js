/**
 * 08-14 sunucu yüzeyi denetimi: canlıda ÖLÇÜLEN dört kusurun regresyon kilidi.
 * Gerçek Express zincirini efemeral portta koşar (route-smoke ile aynı desen):
 *
 *   1. Sürüm ön eki: `/api/v1/health` kökü ve `/ready` 404 veriyordu.
 *   2. Çıplak dizin yolları (`/img`, `/downloads`) 301 → Next 308 → sonsuz döngü.
 *   3. Bozuk JSON gövdesinde İngilizce body-parser mesajı sızıyordu.
 *   4. `/ready` önbelleği EŞ ZAMANLI yükte hiç çalışmıyordu: 50 eş zamanlı
 *      istek 50 `SELECT 1` + 50 `PING` üretiyordu (denetimde ölçüldü).
 *
 * ⚠️ NODE_ENV=test → server.js kendi kendine listen ETMEZ; port burada açılır.
 * ⚠️ Redis testte yok: `after()` iki bağlantıyı da kapatır, yoksa süreç asılı kalır.
 */

import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import app from '../server.js';
import prisma from '../services/db/prisma.js';
import { connection, cacheConnection } from '../services/queue/connection.js';
import { __resetReadyCache } from '../routes/health.js';

let server;
let port;

/* ═══ BAĞIMLILIK DOKUNUŞU SAYACI ═══
   `/ready` iki şeye dokunuyor: `prisma.$queryRaw` ve `cacheConnection.ping`.
   İkisini de sayan sahtelerle değiştiriyoruz; ölçülen şey "kaç kez dokunuldu".
   ⚠️ fakePrisma'da `$queryRaw` YOK (kasıtlı: testte gerçek DB yok) → sahte
      konmadan uç 503 verir, dokunuş sayısı da ölçülemez. */
let dbDokunus = 0;
let redisDokunus = 0;
const ONCEKI_QUERY_RAW = prisma.$queryRaw;
const ONCEKI_PING = cacheConnection.ping;

function sayaclariBagla(gecikmeMs = 60) {
  dbDokunus = 0;
  redisDokunus = 0;
  /* ⚠️ GECİKME ŞART: kontrol anında bitseydi ölçüm ÖNBELLEĞİ ölçerdi, tek-uçuşu
     değil (ilk istek daha ikincisi ayrıştırılmadan biterdi). Gecikme, isteklerin
     kontrol UÇUŞTAYKEN üst üste binmesini garantiler; eski kod burada patlıyor. */
  prisma.$queryRaw = () => {
    dbDokunus += 1;
    return new Promise((resolve) => setTimeout(() => resolve([{ bir: 1 }]), gecikmeMs));
  };
  cacheConnection.ping = () => {
    redisDokunus += 1;
    return new Promise((resolve) => setTimeout(() => resolve('PONG'), gecikmeMs));
  };
}

function sayaclariCoz() {
  prisma.$queryRaw = ONCEKI_QUERY_RAW;
  cacheConnection.ping = ONCEKI_PING;
}

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  port = server.address().port;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  connection.disconnect();
  cacheConnection.disconnect();
  await prisma.$disconnect?.();
});

test('sürüm ön eki: /api/health, /api/v1/health ve /api/v1/health/live üçü de 200', async () => {
  // ⚠️ `/api/health` DURMALI: deploy.sh + scripts/ops/healthcheck.sh onu yokluyor,
  //    rollback kararı ona bağlı. Yeni uçlar onun yerine değil, YANINA eklendi.
  for (const yol of ['/api/health', '/api/v1/health', '/api/v1/health/live']) {
    const res = await fetch(`http://127.0.0.1:${port}${yol}`);
    assert.equal(res.status, 200, `${yol} 200 dönmeli`);
    const body = await res.json();
    assert.equal(typeof body.status, 'string', `${yol} yanıtında status alanı olmalı`);
  }
});

test('/api/v1/health/ready: 404 DEĞİL, ready|not_ready döner ve iç ayrıntı sızdırmaz', async () => {
  const res = await fetch(`http://127.0.0.1:${port}/api/v1/health/ready`);
  // Testte DB/Redis yok → 503 beklenir; ortama bağımlı kalmamak için ikisi de kabul.
  assert.ok([200, 503].includes(res.status), `beklenmeyen durum: ${res.status}`);
  const body = await res.json();
  assert.ok(['ready', 'not_ready'].includes(body.status), 'status ready|not_ready olmalı');
  // Ayrıntı BİLEREK yok (o iş token'lı /deep'in): hangi bağımlılığın düştüğü,
  // hata metni, sürüm vb. hiçbir şey public uçtan çıkmamalı.
  const anahtarlar = Object.keys(body).sort();
  assert.deepEqual(anahtarlar, ['service', 'status', 'timestamp']);
});

test('/api/v1/health/ready: 50 EŞ ZAMANLI istek TEK SELECT 1 + TEK PING üretir (tek-uçuş)', async () => {
  /* ⚠️⚠️ ASIL ÖLÇÜM BU. Önceki sürümde önbellek kontrolü `await`ten önce, yazma
     sonra olduğu için eş zamanlı yükte önbellek HİÇ çalışmıyordu:
       eski kod → DB 50, Redis 50   (denetçi ölçtü, tahmin değil)
       yeni kod → DB  1, Redis  1
     Uç kimlik doğrulamasız olduğu için bu bir performans süsü değil: Prisma
     havuzu (varsayılan cpu*2+1) kimliksiz doldurulabiliyordu ve havuz dolunca
     GERÇEK uygulama sorguları pool_timeout ile düşüyordu.
     Eski davranış "art arda iki istek" testinden geçiyordu; o test tek-uçuşu
     hiç ölçmediği için kusur denetime kadar görünmedi. */
  __resetReadyCache();
  sayaclariBagla();
  try {
    const yanitlar = await Promise.all(
      Array.from({ length: 50 }, () => fetch(`http://127.0.0.1:${port}/api/v1/health/ready`)),
    );
    const durumlar = [...new Set(yanitlar.map((r) => r.status))];
    await Promise.all(yanitlar.map((r) => r.json()));

    assert.deepEqual(durumlar, [200], `hepsi 200 olmalı (görülen: ${durumlar})`);
    assert.equal(dbDokunus, 1, `50 eş zamanlı istek TEK SELECT 1 üretmeli (üretti: ${dbDokunus})`);
    assert.equal(redisDokunus, 1, `50 eş zamanlı istek TEK PING üretmeli (üretti: ${redisDokunus})`);
  } finally {
    sayaclariCoz();
  }
});

test('/api/v1/health/ready: ardışık istekler önbellekten döner (0 ek dokunuş) ve düşmez', async () => {
  __resetReadyCache();
  sayaclariBagla();
  try {
    // Isıtma: önbelleği doldur (1 dokunuş), sonrasında pencere içinde 0 beklenir.
    const ilk = await fetch(`http://127.0.0.1:${port}/api/v1/health/ready`);
    assert.equal(ilk.status, 200);
    await ilk.json();
    dbDokunus = 0;
    redisDokunus = 0;

    for (let i = 0; i < 5; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      const res = await fetch(`http://127.0.0.1:${port}/api/v1/health/ready`);
      assert.equal(res.status, 200, 'önbellek isteği düşürmemeli');
      // eslint-disable-next-line no-await-in-loop
      await res.json();
    }
    assert.equal(dbDokunus, 0, `ardışık istekler DB'ye dokunmamalı (dokundu: ${dbDokunus})`);
    assert.equal(redisDokunus, 0, `ardışık istekler Redis'e dokunmamalı (dokundu: ${redisDokunus})`);
  } finally {
    sayaclariCoz();
    // Sonraki testler gerçek (DB'siz) durumu görsün; sahte "ready" sızmasın.
    __resetReadyCache();
  }
});

test('çıplak dizin yolları YÖNLENDİRMİYOR (/img ve /downloads sonsuz döngü üretiyordu)', async () => {
  // ⚠️ Asıl ölçüm bu: 301 + Location dönerse Next `trailingSlash:false` ile geri
  //    308 atıyor ve tarayıcı ERR_TOO_MANY_REDIRECTS veriyor.
  for (const yol of ['/img', '/downloads']) {
    const res = await fetch(`http://127.0.0.1:${port}${yol}`, { redirect: 'manual' });
    assert.ok(res.status < 300 || res.status >= 400, `${yol} 3xx dönmemeli (döndü: ${res.status})`);
    assert.equal(res.headers.get('location'), null, `${yol} Location başlığı yazmamalı`);
    assert.equal(res.status, 404);
  }
});

test('gerçek statik dosya hâlâ servis ediliyor (redirect:false yan etki yapmadı)', async () => {
  const res = await fetch(`http://127.0.0.1:${port}/favicon.svg`);
  assert.equal(res.status, 200);
});

test('bozuk JSON gövdesi Türkçe hata verir (body-parser İngilizcesi sızmıyor)', async () => {
  const res = await fetch(`http://127.0.0.1:${port}/api/audit`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{bozuk',
  });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.match(body.message, /geçerli JSON değil/i);
  assert.doesNotMatch(body.message, /Expected property name|JSON at position/i, 'İngilizce parser metni sızmamalı');
});
