/**
 * Chromium çıkış proxy'si. Her HTTP isteği ve HTTPS CONNECT tüneli için host'u
 * yeniden doğrular, sonra soketi yalnız doğrulanan public IP'ye bağlar. Böylece
 * redirect ve DNS-rebinding, Playwright interception davranışından bağımsız
 * olarak ağ bağlantısı kurulmadan önce engellenir.
 */

import http from 'node:http';
import net from 'node:net';
import { resolvePublicAddress } from './ssrf.js';

const SOCKET_TIMEOUT_MS = 20_000;

function writeSocketError(socket, code, message) {
  if (!socket.destroyed) {
    socket.end(`HTTP/1.1 ${code} ${message}\r\nConnection: close\r\n\r\n`);
  }
}

function cleanProxyHeaders(headers, host) {
  const out = { ...headers, host };
  delete out['proxy-authorization'];
  delete out['proxy-connection'];
  return out;
}

export async function resolveHttpProxyTarget(rawUrl, lookup) {
  const target = new URL(rawUrl);
  if (target.protocol !== 'http:' || target.username || target.password) throw new Error('engellenen proxy hedefi');
  const resolved = await resolvePublicAddress(target.hostname, lookup);
  return { target, ...resolved };
}

export async function resolveConnectProxyTarget(authority, lookup) {
  if (!authority || !authority.includes(':')) throw new Error('geçersiz CONNECT hedefi');
  const target = new URL(`http://${authority}`);
  const port = Number(target.port);
  if (!port || port < 1 || port > 65535) throw new Error('geçersiz CONNECT portu');
  const resolved = await resolvePublicAddress(target.hostname, lookup);
  return { port, ...resolved };
}

export function createSafeProxy({ lookup } = {}) {
  const proxy = http.createServer(async (req, res) => {
    let target;
    try {
      let address;
      let family;
      ({ target, address, family } = await resolveHttpProxyTarget(req.url, lookup));
      const upstream = http.request({
        host: address,
        family,
        port: Number(target.port) || 80,
        method: req.method,
        path: `${target.pathname}${target.search}`,
        headers: cleanProxyHeaders(req.headers, target.host),
        agent: false,
      }, (upstreamRes) => {
        res.writeHead(upstreamRes.statusCode || 502, upstreamRes.headers);
        upstreamRes.pipe(res);
      });
      upstream.setTimeout(SOCKET_TIMEOUT_MS, () => upstream.destroy(new Error('proxy zaman aşımı')));
      upstream.on('error', () => {
        if (!res.headersSent) res.writeHead(502);
        res.end();
      });
      req.pipe(upstream);
    } catch (err) {
      res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
      res.end(err.message || 'engellenen proxy hedefi');
    }
  });

  /* ⚠️⚠️ HAM SOKETİ DEVRALAN HER İŞLEYİCİ İLK İŞ OLARAK `error` DİNLER
     (08-28 hata düzeltmesi). `http` sunucusu 'connect'/'upgrade' olaylarını
     yaymadan ÖNCE kendi soket dinleyicilerini kaldırıyor; soket bu andan
     itibaren SAHİPSİZ. Dinleyici bağlanana kadar geçen sürede istemciden gelen
     tek bir RST, dinleyicisiz bir `error` olayına ve oradan UNCAUGHT
     EXCEPTION'a dönüşüyordu. `geo-render-service/server.js` içinde
     `uncaughtException` yakalayıcısı YOK, yani süreç gerçekten ölüyordu.
     Ölçüldü (gerçek modül, sahte lookup, dış ağa çıkmadan): CONNECT + istemci
     RST -> exit 42 (ECONNRESET), upgrade + RST -> exit 42; nazik FIN'de ayakta.
     Servis `concurrency=1` ve PAYLAŞILAN: süreç ölünce uçuştaki BÜTÜN
     kiracıların render'ı 502 alıyor ve `restart: unless-stopped` arızayı
     görünmez kılıyor.
     ⚠️ `writeSocketError` içindeki `!socket.destroyed` kontrolü BU SORUNU
        ÇÖZMEZ: sorun yazmada değil OKUMADA. RST, hiçbir şey yazmasak da
        soketin okuma tarafında hata üretir.
     ⚠️ Açık pencere `'connect'` olayı ile `upstream.once('connect')` ARASIYDI:
        DNS çözümü `await` edildiği için pencere milisaniyeler değil, çözüm
        süresi kadar. */
  proxy.on('connect', async (req, clientSocket, head) => {
    let upstream = null;
    let istemciKapandi = false;

    clientSocket.on('error', () => {
      clientSocket.destroy();
      if (upstream) upstream.destroy();
    });
    /* ⚠️ Kapanış dinleyicisi de EN BAŞTA: eskiden yalnız upstream kurulduktan
       sonra bağlanıyordu, yani DNS beklenirken kapanan bir istemcide upstream
       sahipsiz açılıp asılı kalabiliyordu. */
    clientSocket.once('close', () => {
      istemciKapandi = true;
      if (upstream) upstream.destroy();
    });

    try {
      const { address, family, port } = await resolveConnectProxyTarget(req.url, lookup);
      upstream = net.connect({ host: address, family, port });

      let tunelAcik = false;
      /* ⚠️ `on`, `once` DEĞİL: tünel kurulduktan sonra gelen İKİNCİ bir hata da
         dinleyicisiz kalmamalı (`once` ilk hatadan sonra kendini siliyordu). */
      upstream.on('error', () => {
        upstream.destroy();
        // Tünel açıldıktan sonra HTTP durum satırı yazmak tünele çöp basmaktır;
        // o hâlde yapılacak tek doğru şey soketi kapatmak.
        if (tunelAcik) {
          clientSocket.destroy();
          return;
        }
        writeSocketError(clientSocket, 502, 'Bad Gateway');
      });
      upstream.setTimeout(SOCKET_TIMEOUT_MS, () => upstream.destroy(new Error('proxy zaman aşımı')));

      // İstemci beklerken gittiyse hedefe hiç bağlanmayalım.
      if (istemciKapandi) {
        upstream.destroy();
        return;
      }

      upstream.once('connect', () => {
        tunelAcik = true;
        clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        if (head.length) upstream.write(head);
        upstream.pipe(clientSocket);
        clientSocket.pipe(upstream);
      });
    } catch (err) {
      writeSocketError(clientSocket, 403, 'Forbidden');
    }
  });

  proxy.on('upgrade', (_req, socket) => {
    // ⚠️ Yukarıdaki gerekçenin aynısı: 403 yazmadan ÖNCE hata dinleyicisi.
    socket.on('error', () => socket.destroy());
    writeSocketError(socket, 403, 'Forbidden');
  });
  return proxy;
}

export async function startSafeProxy() {
  const proxy = createSafeProxy();
  await new Promise((resolve, reject) => {
    proxy.once('error', reject);
    proxy.listen(0, '127.0.0.1', resolve);
  });
  const address = proxy.address();
  return { proxy, url: `http://127.0.0.1:${address.port}` };
}

export default { resolveHttpProxyTarget, resolveConnectProxyTarget, createSafeProxy, startSafeProxy };
