/**
 * TOR ÇIKIŞ KATMANI — erişim probunun örnekleyicisi.
 *
 * Karar mantığı burada DEĞİL (bkz. `erisimProbu.js`); burası yalnız aynı URL'yi
 * çok sayıda farklı çıkış IP'sinden çekip ham örnek üretir.
 *
 * ⚠️⚠️ ÜLKE BAŞINA AYRI TOR ÖRNEĞİ GEREKİYOR. `ExitNodes` torrc'de GLOBAL bir
 *    ayar, istek başına seçilemiyor. O yüzden compose'da ülke grubu başına bir
 *    tor konteyneri kalkıyor ve buraya `TOR_EXITS` ile host:port olarak
 *    veriliyor:
 *      TOR_EXITS="de=tor-eu:9050,us=tor-us:9050,nl=tor-nl:9050"
 *    Her konteynerin torrc'sinde: `ExitNodes {de}` + `StrictNodes 1`.
 *
 * ⚠️⚠️ TR AYAĞI TOR'DAN GELMİYOR, GELEMEZ. Türkiye'de çıkış rölesi çok az;
 *    `ExitNodes {tr}` istikrarlı örnek üretmiyor. Referans (temel) örnek bu
 *    yüzden Tor'dan değil, `safeGet` ile KENDİ sunucumuzdan alınıyor. Yani
 *    "ülke kuralı" kararı "bizim çıkışımız açık + yabancı çıkışlar kapalı"
 *    desenine dayanıyor. Sunucun yurtdışına taşınırsa bu desen anlamını
 *    kaybeder — taşınma olursa burayı gözden geçir.
 *
 * ⚠️ DEVRE AYRIMI `IsolateSOCKSAuth` İLE. torrc'de `SocksPort 0.0.0.0:9050
 *    IsolateSOCKSAuth` varsa, FARKLI SOCKS kullanıcı adı = FARKLI devre =
 *    farklı çıkış IP'si. Kontrol portuna bağlanıp `SIGNAL NEWNYM` göndermeye
 *    gerek yok; o komut ~10 saniyede bir sınırlı ve tüm devreleri birden
 *    döndürüyor, yani paralel örneklemeye uygun değil.
 *
 * ⚠️ `socks5h` — "h" şart: DNS'i de çıkış düğümü çözer. `socks5` (h'siz)
 *    yazarsan hostname'i biz çözeriz ve testin ölçtüğü şey bozulur (site,
 *    bizim çözümlememize göre değil, çıkışın gördüğüne göre yanıt vermeli).
 */

import { setTimeout as bekle } from 'node:timers/promises';
import { icerikOzeti, siniflandir } from './erisimProbu.js';

/** Tor yavaş: doğrudan istekten cömert timeout. */
const VARSAYILAN_TIMEOUT = 25_000;
/** Gövdenin yalnız başı gerekiyor (challenge imzası ve başlık orada). */
const MAX_GOVDE = 256 * 1024;

/** `TOR_EXITS` çözümler: "de=tor-eu:9050,us=tor-us:9050" → { de:'tor-eu:9050', … } */
export function cikislariCoz(ham) {
  const out = {};
  for (const parca of String(ham || '').split(',')) {
    const [ulke, adres] = parca.split('=').map((s) => (s || '').trim());
    if (!ulke || !adres) continue;
    if (!/^[a-z]{2}$/i.test(ulke)) continue;
    if (!/^[\w.-]+:\d{2,5}$/.test(adres)) continue;
    out[ulke.toLowerCase()] = adres;
  }
  return out;
}

/**
 * SOCKS agent üretir. `socks-proxy-agent` LAZY yükleniyor: prob kapalıyken
 * (varsayılan) paket hiç import edilmesin, testler de ona bağlı kalmasın.
 */
async function socksAgent(adres, etiket) {
  let SocksProxyAgent;
  try {
    ({ SocksProxyAgent } = await import('socks-proxy-agent'));
  } catch {
    throw new Error('socks-proxy-agent kurulu değil; erişim probu çalışamaz');
  }
  // kullanıcı adı = devre etiketi ⇒ IsolateSOCKSAuth her etikete ayrı devre verir
  return new SocksProxyAgent(`socks5h://${etiket}:x@${adres}`);
}

/**
 * Tek örnek. HİÇBİR ZAMAN FIRLATMAZ — hata da bir gözlemdir ve `hata` sınıfına
 * düşer. ⚠️ Fırlatan bir sürüm yazma: bir devrenin çökmesi tüm taramayı
 * düşürmemeli, ayrıca `karar()` hata örneklerini bilerek geçersiz sayıyor.
 */
export async function ornekAl(url, { adres, etiket, timeout = VARSAYILAN_TIMEOUT, ua } = {}) {
  const t0 = Date.now();
  try {
    const agent = await socksAgent(adres, etiket);
    const { default: axios } = await import('axios');
    const yanit = await axios.get(url, {
      timeout,
      httpAgent: agent,
      httpsAgent: agent,
      responseType: 'text',
      maxContentLength: MAX_GOVDE,
      maxRedirects: 3,
      // ⚠️ Tarayıcı UA: bu prob "tanınmayan sıradan ziyaretçi"yi taklit ediyor.
      //    Kendi bot UA'mızla gidersek WAF'ın bota davranışını ölçeriz, oysa
      //    soru "bilmediği bir istemciye ne yapıyor".
      headers: { 'User-Agent': ua || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
      validateStatus: () => true,
      decompress: true,
    });
    const govde = typeof yanit.data === 'string' ? yanit.data : '';
    const ornek = { status: yanit.status, govde: govde.slice(0, 4000), ozet: icerikOzeti(govde), ms: Date.now() - t0 };
    return { ...ornek, sinif: siniflandir(ornek) };
  } catch (e) {
    const ornek = { hata: e?.code || e?.message || 'bilinmeyen', ms: Date.now() - t0 };
    return { ...ornek, sinif: 'hata' };
  }
}

/**
 * Bir ülke için N örnek. Her örnek farklı etiket ⇒ farklı devre ⇒ farklı IP.
 * ⚠️ Aralarında küçük bir gecikme var: aynı anda 8 devre kurmak tor'u
 *    tıkıyor ve hepsi zaman aşımına düşüp sahte "engel" üretiyordu.
 */
export async function ulkeOrnekle(url, adres, adet, { gecikmeMs = 250, ...opt } = {}) {
  const isler = [];
  for (let i = 0; i < adet; i++) {
    isler.push(
      bekle(i * gecikmeMs).then(() => ornekAl(url, { adres, etiket: `p${i}-${Date.now()}`, ...opt })),
    );
  }
  return Promise.all(isler);
}

export default { cikislariCoz, ornekAl, ulkeOrnekle };
