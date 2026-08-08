/**
 * ERİŞİM PROBU — orkestrasyon.
 *
 * Akış: TEMEL örnek (kendi sunucumuz, `safeGet`, dürüst UA) + her ülke için N
 * Tor örneği → `karar()` → rapor cümlesi.
 *
 * ⚠️ BAYRAKLA KAPALI (`ACCESS_PROBE=false` varsayılan). Kapalıyken hiçbir ağ
 *    isteği yapılmaz, `socks-proxy-agent` bile import edilmez; çağıran
 *    `{ calisti:false }` alır ve akışına devam eder.
 *
 * ⚠️ BU YOL NORMAL TARAMANIN PARÇASI DEĞİL. `safeGet`e dokunulmadı; oradaki
 *    SSRF koruması (ssrfSafeLookup) yerinde. Buradaki Tor isteklerinde o
 *    koruma yok — gerekmiyor da, çünkü Tor çıkışı bizim iç ağımıza route
 *    edemez. Yine de bu fonksiyonu güvenilmeyen URL'lerle çağırırken
 *    `assertPublicHttpUrl` ile şekil doğrulaması yapılıyor.
 */

import env from '../../config/env.js';
import { assertPublicHttpUrl } from '../ssrfGuard.js';
import { safeGet } from '../ssrfGuard.js';
import { karar, rapor, siniflandir, icerikOzeti } from './erisimProbu.js';
import { cikislariCoz, ulkeOrnekle } from './torCikis.js';

const VARSAYILAN_ADET = 8;

/** Prob açık ve en az bir çıkış tanımlı mı? */
export function probAcik() {
  return env.ACCESS_PROBE === 'true' && Object.keys(cikislariCoz(env.TOR_EXITS)).length > 0;
}

/**
 * @param {string} rawUrl
 * @returns {Promise<{calisti:boolean, sonuc?:object, cumle?:string, sebep?:string}>}
 */
export async function erisimTara(rawUrl, { adet = Number(env.ACCESS_PROBE_SAMPLES) || VARSAYILAN_ADET } = {}) {
  if (!probAcik()) return { calisti: false, sebep: 'kapali' };

  const url = await assertPublicHttpUrl(rawUrl);
  const cikislar = cikislariCoz(env.TOR_EXITS);

  // TEMEL: kendi sunucumuz, kendi dürüst UA'mızla. ⚠️ Bunu Tor'dan alma —
  // TR'de çıkış rölesi neredeyse yok, desenin referans ayağı burası.
  let temel;
  try {
    const y = await safeGet(url, { timeout: 10_000, maxRedirects: 3 });
    const govde = typeof y.data === 'string' ? y.data : '';
    temel = { status: y.status, govde: govde.slice(0, 4000), ozet: icerikOzeti(govde) };
  } catch (e) {
    temel = { hata: e?.code || e?.message || 'bilinmeyen' };
  }
  temel.sinif = siniflandir(temel);

  // ⚠️ Ülkeler SIRAYLA örnekleniyor, paralel değil: tek tor süreci paralel
  //    devre kurmakta tıkanıyor ve zaman aşımları sahte "engel" üretiyor.
  const ulkeler = {};
  for (const [ulke, adres] of Object.entries(cikislar)) {
    ulkeler[ulke] = await ulkeOrnekle(url, adres, adet);
  }

  const sonuc = karar(temel, ulkeler);
  return { calisti: true, sonuc, cumle: rapor(sonuc) };
}

export default { erisimTara, probAcik };
