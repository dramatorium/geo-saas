import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { isPrivateIp, resolvePublicAddress } from '../../geo-render-service/ssrf.js';
import { createSafeProxy, resolveConnectProxyTarget, resolveHttpProxyTarget } from '../../geo-render-service/safeProxy.js';
import {
  DEFAULT_MAX_HTML_BYTES,
  assertHtmlWithinLimit,
  resolveMaxHtmlBytes,
} from '../../geo-render-service/limits.js';

test('render SSRF guard IPv4-mapped, link-local ve multicast IPv6 adreslerini engeller', () => {
  for (const ip of [
    '::ffff:7f00:1', '::ffff:a9fe:a9fe', '::7f00:1', '64:ff9b::7f00:1',
    '64:ff9b:1::7f00:1', '2002:7f00:1::', 'fe90::1', 'febf::1', 'ff02::1',
    '198.18.0.1', '192.0.2.1', '203.0.113.1',
  ]) {
    assert.equal(isPrivateIp(ip), true, `${ip} engellenmeli`);
  }
  assert.equal(isPrivateIp('2606:4700:4700::1111'), false);
});

test('resolvePublicAddress karışık public/private DNS cevabını reddeder', async () => {
  const lookup = async () => [
    { address: '93.184.216.34', family: 4 },
    { address: '127.0.0.1', family: 4 },
  ];
  await assert.rejects(() => resolvePublicAddress('example.com', lookup), /SSRF/);
});

test('safe proxy her HTTP hedefinde private IP bağlantısını kurulmadan reddeder', async () => {
  await assert.rejects(
    () => resolveHttpProxyTarget('http://169.254.169.254/latest/meta-data'),
    /SSRF/
  );
  await assert.rejects(
    () => resolveConnectProxyTarget('169.254.169.254:443'),
    /SSRF/
  );
});

/* ⚠️⚠️ NÖBETÇİ (08-28): HAM SOKETİ DEVRALAN İŞLEYİCİ HATA DİNLEMEZSE SÜREÇ ÖLÜR.
   `http` sunucusu 'connect'/'upgrade' olaylarını yaymadan önce kendi soket
   dinleyicilerini kaldırıyor. Dinleyicisiz kalan soketteki tek bir RST uncaught
   exception'a dönüşüyor ve `geo-render-service/server.js`te yakalayıcı YOK:
   süreç gerçekten ölüyor. Servis `concurrency=1` ve paylaşılan, yani uçuştaki
   BÜTÜN kiracıların render'ı 502 alıyor; `restart: unless-stopped` bunu gizliyor.
   Ölçüldü (düzeltmeden önce, gerçek modül + sahte lookup): iki senaryo da
   ECONNRESET ile exit 42.
   ⚠️ DIŞ AĞA ÇIKMIYOR: `lookup` asla çözülmeyen bir söz döndürüyor, yani
      işleyici tam da açık pencerede (DNS beklerken) yakalanıyor ve hiçbir
      upstream bağlantısı kurulmuyor. */
async function rstSenaryosu(istek, { veriBekle = false } = {}) {
  const yakalanan = [];
  const dinleyici = (err) => yakalanan.push(err);
  process.on('uncaughtException', dinleyici);

  let lookupCagrildi;
  const lookupSozu = new Promise((resolve) => { lookupCagrildi = resolve; });
  const proxy = createSafeProxy({
    lookup: () => { lookupCagrildi(); return new Promise(() => {}); },
  });
  await new Promise((resolve) => proxy.listen(0, '127.0.0.1', resolve));

  const client = net.connect(proxy.address().port, '127.0.0.1');
  client.on('error', () => {});
  await new Promise((resolve) => client.once('connect', resolve));

  const ilkVeri = new Promise((resolve) => client.once('data', resolve));
  client.write(istek);
  // ⚠️ SABİT UYKU YOK: sunucunun isteği GERÇEKTEN aldığını bekliyoruz, yoksa
  //    yavaş bir makinede test hiç senaryoyu koşmadan yeşil geçerdi.
  await (veriBekle ? ilkVeri : lookupSozu);

  client.resetAndDestroy();
  await new Promise((resolve) => setTimeout(resolve, 250));

  process.off('uncaughtException', dinleyici);
  proxy.close();
  proxy.unref();
  return yakalanan;
}

test('⚠️⚠️ CONNECT tünelinde istemci RST\'i render servisini DÜŞÜRMÜYOR', async () => {
  const yakalanan = await rstSenaryosu('CONNECT ornek.example:443 HTTP/1.1\r\nHost: ornek.example:443\r\n\r\n');
  assert.deepEqual(yakalanan.map((e) => e.code || e.message), [],
    'CONNECT soketinde yakalanmayan hata var; süreç üretimde ölürdü');
});

test('⚠️⚠️ upgrade isteğinde istemci RST\'i render servisini DÜŞÜRMÜYOR', async () => {
  const yakalanan = await rstSenaryosu(
    'GET / HTTP/1.1\r\nHost: ornek.example\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n',
    { veriBekle: true }
  );
  assert.deepEqual(yakalanan.map((e) => e.code || e.message), [],
    'upgrade soketinde yakalanmayan hata var; süreç üretimde ölürdü');
});

test('render HTML boyut sınırı geçersiz ayarlarda güvenli varsayılana döner ve büyük çıktıyı reddeder', () => {
  assert.equal(resolveMaxHtmlBytes('-1'), DEFAULT_MAX_HTML_BYTES);
  assert.equal(resolveMaxHtmlBytes(String(128 * 1024)), 128 * 1024);
  assert.doesNotThrow(() => assertHtmlWithinLimit('a'.repeat(100), 100));
  assert.throws(() => assertHtmlWithinLimit('ş'.repeat(100), 100), /boyut sınırını/);
});
