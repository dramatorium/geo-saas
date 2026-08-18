/**
 * 08-18 GÜVENLİK DENETİMİNDE KAPATILAN DELİKLERİN NÖBETÇİLERİ.
 *
 * ⚠️⚠️ NEDEN TEST, NEDEN YORUM DEĞİL. Üçü de "eksik olan bir şey": olmayan bir
 *    sınırlayıcı, olmayan bir parola, olması gerekmeyen bir env_file. Eksikler
 *    sessizdir; geri geldiklerinde hiçbir hata çıkmaz, hiçbir test kırılmaz,
 *    yalnız koruma yok olur. Yorum bunu engellemiyor, nöbetçi engelliyor.
 *
 * ⚠️ Yapılandırma dosyaları METİNDEN okunuyor (docker-compose YAML'ı bu takımda
 *    ayrıştırılmıyor). Kaba ama doğru yerde: aranan şey tek bir satırın varlığı.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const oku = (yol) => readFileSync(new URL(yol, import.meta.url), 'utf8');

/* ─────────────── /mcp hız sınırı ─────────────── */

test('⚠️⚠️ MCP: kimliksiz tarama ucu HIZ SINIRLI', async () => {
  /* Bu uç kimliksiz ve her isteği içeriden `/api/audit`e tam bir site taraması
     açıyor (dış ağ çekimi + CPU + motor kotası). Sınırsızken kimliksiz biri
     sağlayıcı kotamızı tüketebiliyordu; ayrıca iç çağrı 127.0.0.1'den geldiği
     için `/api/audit`in IP sınırı TÜM MCP trafiğini tek kovaya topluyordu. */
  const kaynak = oku('../../routes/mcp.js');
  assert.match(kaynak, /mcpLimiter/, 'MCP ucunda hiz siniri YOK');
  assert.match(kaynak, /router\.use\(mcpLimiter\)/, 'sinir tum fiillere uygulanmali');
});

test('MCP: sinirlayici KENDI kovasinda (public tarama formunu ac birakmiyor)', async () => {
  /* `apiWriteLimiter`a bindirilseydi landing'in public tarama formuyla aynı
     kovayı paylaşırdı ve ajan trafiği gerçek ziyaretçiyi 429'a düşürürdü.
     ⚠️ `middleware/rateLimiters.js` İÇE AKTARILAMAZ: modül yüklenirken Redis
        istemcisi açıyor ve süreç kapanmadığı için test takımı ASILIYOR. Depo
        bu tuzağı `test/hiz-siniri-gorunur.test.js:27`de zaten belgelemiş;
        aynı yöntemle kaynak metninden ölçüyorum. */
  const kaynak = oku('../../middleware/rateLimiters.js');
  assert.match(kaynak, /export const mcpLimiter = rateLimit\(/, 'mcpLimiter tanimli degil');
  assert.match(kaynak, /makeStore\('rl:mcp:'\)/, 'MCP kendi Redis on ekini kullanmali');
});

/* ─────────────── Redis parolası ─────────────── */

test('⚠️⚠️ REDIS: parola destegi compose ta TANIMLI', async () => {
  /* Redis parolasızdı ve compose ağındaki her konteyner tam erişimliydi; o ağda
     dış içerik işleyen `semantic` ve `landing` de var. Oradan BullMQ kuyruğuna
     iş enjekte edilip `worker` üzerinde çalıştırılabilirdi. */
  const compose = oku('../../docker-compose.yml');
  assert.match(compose, /requirepass/, 'redis servisinde requirepass YOK');
  assert.match(
    compose,
    /--requirepass",\s*"\$\{REDIS_PASSWORD:-\}"/,
    'parola bos birakilinca dagitim kirilmamali (varsayilan bos olmali)',
  );
});

test('REDIS: ornek env IKI degiskeni de yaziyor', async () => {
  /* Yalnız biri yazılırsa api ve worker Redis'e bağlanamaz: kuyruklar durur,
     hız sınırlayıcılar fail-open'a düşer. İkisi birlikte belgelenmeli. */
  const ornek = oku('../../.env.production.example');
  assert.match(ornek, /^REDIS_PASSWORD=/m, 'REDIS_PASSWORD ornekte yok');
  assert.match(ornek, /^REDIS_URL=redis:\/\/:/m, 'REDIS_URL parolali bicimde degil');
});

/* ─────────────── sır yüzeyinin daraltılması ─────────────── */

test('⚠️⚠️ SEMANTIC: NLP servisine tum sir seti VERILMIYOR', async () => {
  /* Bu servise `env_file: .env` ile veritabanı bağlantısı, iyzico anahtarları
     ve altı motorun API anahtarı veriliyordu. Oysa `geo-semantic-service/`
     içinde tek bir `os.environ` OKUMASI yok. Dış içerik işleyen bir serviste
     bir RCE, patlama yarıçapını doğrudan tahsilata genişletirdi. */
  const compose = oku('../../docker-compose.yml');
  const bas = compose.indexOf('\n  semantic:');
  assert.ok(bas > 0, 'semantic servisi compose ta bulunamadi');
  /* Bir sonraki servis tanımına kadar olan blok. */
  const kalan = compose.slice(bas + 1);
  const son = kalan.search(/\n  [a-z][a-z0-9_-]*:\n/);
  const blok = son > 0 ? kalan.slice(0, son) : kalan;

  assert.ok(!/^\s*env_file:/m.test(blok), 'semantic servisine env_file GERI KONMUS');
});

test('SEMANTIC: servis gercekten env okumuyor (varsayim degil, olcum)', async () => {
  /* ⚠️ Yukarıdaki nöbetçinin ÖN KOŞULU. Servis bir gün env okumaya başlarsa
     `env_file`i kaldırmış olmak onu sessizce bozar; o zaman doğru hamle
     `environment:` ile tek tek geçirmek olur, `env_file`i geri koymak değil.
     Bu test o günü yakalıyor. */
  const { readdirSync, statSync } = await import('node:fs');
  const { fileURLToPath } = await import('node:url');
  const kok = fileURLToPath(new URL('../../geo-semantic-service/', import.meta.url));

  /* ⚠️⚠️ YALNIZ BİZİM YAZDIĞIMIZ KAYNAK TARANIR, BAĞIMLILIKLAR TARANMAZ.
     İlk sürüm klasörü koşulsuz geziyordu ve yereldeki `.venv/` yüzünden
     12.682 üçüncü taraf `.py` dosyasını da okuyordu; torch/pydantic/spacy
     doğal olarak `os.environ` kullanıyor, test 289 sahte bulguyla düşüyordu.
     ⚠️ ASIL TEHLİKE DÜŞMESİ DEĞİLDİ: CI'da `.venv` OLMADIĞI için orada
        YEŞİL geçiyordu. Yani nöbetçi, koştuğu yere göre farklı şey ölçüyordu
        ve "CI yeşil" hiçbir şey söylemiyordu. Bu depo aynı sınıfı daha önce
        panel nöbetçilerinde de yaşadı: bir nöbetçi, yakalayacağını iddia
        ettiği şeyi gerçekten yakalayana kadar doğrulanmalı.
     ⚠️ Liste ADLA eleniyor, yol parçasıyla değil: `site-packages` bir üst
        klasörün adı olabiliyor ve o dalın tamamı kesilmeli. */
  const ATLANAN_KLASORLER = new Set([
    '.venv', 'venv', 'env', '.env',
    '__pycache__', '.pytest_cache', '.mypy_cache', '.ruff_cache',
    'site-packages', 'dist-packages', 'node_modules', '.git',
  ]);
  const dosyalar = [];
  const gez = (dizin) => {
    for (const ad of readdirSync(dizin)) {
      if (ATLANAN_KLASORLER.has(ad)) continue;
      const yol = `${dizin}/${ad}`;
      if (statSync(yol).isDirectory()) gez(yol);
      else if (ad.endsWith('.py')) dosyalar.push(yol);
    }
  };
  gez(kok);
  /* Kaynak dosya sayısı bugün 3 (main.py, nlp.py, routes/semantic.py). Üst
     sınır, elemenin bir gün gevşeyip bağımlılıkları geri almasını yakalar:
     o hâlde sayı binlere fırlar ve test "elek bozuldu" der, sessizce
     289 sahte bulgu raporlamaz. */
  assert.ok(dosyalar.length > 0, 'python dosyasi bulunamadi, test bos calisiyor');
  assert.ok(
    dosyalar.length < 50,
    `elek bozuldu: ${dosyalar.length} dosya tarandi, bagimliliklar da giriyor olmali`,
  );

  const okuyanlar = [];
  for (const yol of dosyalar) {
    const metin = readFileSync(yol, 'utf8');
    /* `setdefault` env OKUMASI degil YAZMASI: hariç. */
    const satirlar = metin.split('\n').filter((s) => /os\.environ|os\.getenv/.test(s) && !/setdefault/.test(s));
    if (satirlar.length) okuyanlar.push(`${yol.split('/').slice(-2).join('/')}: ${satirlar.length} satir`);
  }

  assert.deepEqual(
    okuyanlar, [],
    `semantic servisi artik env OKUYOR; env_file yerine environment: ile TEK TEK gecir -> ${okuyanlar.join(' | ')}`,
  );
});
