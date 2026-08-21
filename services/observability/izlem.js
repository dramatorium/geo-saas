/**
 * İZLEM BAĞLAMI — bir isteği/işi uçtan uca takip eden kimlik.
 *
 * ⚠️⚠️ NEDEN VAR. Bir müşteri "dünkü ölçümüm neden çalışmadı?" dediğinde bugün
 *    cevap log dosyalarında avlanarak aranıyor: HTTP isteği, kullanım
 *    rezervasyonu, BullMQ işi, sağlayıcı çağrısı, ölçüm ve DB yazımı AYRI
 *    satırlar ve aralarında hiçbir ortak kimlik YOK. Tarandı (08-21): kod
 *    tabanında `requestId`/`correlationId` diye bir şey hiç yok.
 *    Bu modül o ortak kimliği koyuyor.
 *
 * ⚠️⚠️ `AsyncLocalStorage` KULLANILIYOR, PARAMETRE GEÇİRİLMİYOR, bilerek.
 *    Bağlamı elden ele geçirmek her fonksiyonun imzasını değiştirmek demekti
 *    (yüzlerce çağrı) ve bir yerde unutulduğu anda zincir sessizce kopardı.
 *    ALS ile bağlam asenkron çağrı ağacı boyunca kendiliğinden taşınıyor.
 *
 * ⚠️⚠️ BU DOSYA `logger`I IMPORT ETMEZ. Logger bu dosyayı import ediyor
 *    (her log satırına bağlamı basmak için); ters yönde bir import döngüsel
 *    bağımlılık üretir ve açılışta sessizce `undefined` logger'a yol açar.
 *
 * ⚠️ KİMLİK BİÇİMİ W3C `trace-id` (32 hex). OpenTelemetry'ye geçildiğinde bu
 *    kimlik olduğu gibi trace id olarak kullanılabiliyor; şimdi rastgele bir
 *    biçim seçmek, o geçişte bütün geçmiş kayıtları eşleşmez yapardı.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import { randomBytes } from 'node:crypto';

const depo = new AsyncLocalStorage();

/** Yeni izlem kimliği (W3C trace-id: 32 hex). */
export function izlemKimligiUret() {
  return randomBytes(16).toString('hex');
}

/**
 * Dışarıdan gelen kimliği temizler.
 *
 * ⚠️⚠️ DOĞRULAMA ŞART, KOZMETİK DEĞİL. Bu değer istemciden geliyor ve her log
 *    satırına yazılıyor. Süzülmezse içine satır sonu/JSON kaçışı konarak LOG
 *    ENJEKSİYONU yapılabilir: saldırgan uydurma log kaydı üretir, gerçek
 *    kaydı gizler ya da log toplayıcıyı bozar. Yalnız hex kabul ediliyor.
 * @returns {string|null} geçerliyse normalize kimlik, değilse null
 */
export function kimlikTemizle(ham) {
  if (typeof ham !== 'string') return null;
  const s = ham.trim().toLowerCase();
  return /^[0-9a-f]{8,64}$/.test(s) ? s : null;
}

/**
 * W3C `traceparent` başlığından trace-id çıkarır (varsa).
 * Biçim: `00-<32 hex trace-id>-<16 hex span-id>-<2 hex flags>`
 */
export function traceparentCoz(ham) {
  if (typeof ham !== 'string') return null;
  const m = ham.trim().match(/^00-([0-9a-f]{32})-[0-9a-f]{16}-[0-9a-f]{2}$/i);
  return m ? m[1].toLowerCase() : null;
}

/** Şu anki bağlam ya da `null`. */
export function izlem() {
  return depo.getStore() ?? null;
}

/** Şu anki izlem kimliği ya da `null`. */
export function izlemId() {
  return depo.getStore()?.izlemId ?? null;
}

/**
 * Verilen bağlamla bir çağrı ağacı başlatır.
 * Kimlik verilmezse üretilir; böylece bağlamsız çağrı diye bir şey olmuyor.
 */
export function izlemIle(baglam, fn) {
  const b = { ...(baglam || {}) };
  if (!b.izlemId) b.izlemId = izlemKimligiUret();
  return depo.run(b, fn);
}

/**
 * Mevcut bağlamı ZENGİNLEŞTİRİR (yerinde).
 *
 * ⚠️ İstek ilerledikçe kim olduğumuzu öğreniyoruz: kimlik doğrulama sonrası
 *    `userId`/`workspaceId`, tenant çözüldükten sonra `tenantId`. Bunları
 *    baştan bilmek mümkün değil; bağlam bu yüzden değiştirilebilir bir nesne.
 * ⚠️ `null`/`undefined` değerler YAZILMIYOR: var olan bir alanı boş bir
 *    değerle ezmek, elimizdeki tek ipucunu silmek olurdu.
 * @returns {boolean} bağlam var mıydı
 */
export function baglamEkle(alanlar) {
  const b = depo.getStore();
  if (!b || !alanlar || typeof alanlar !== 'object') return false;
  for (const [k, v] of Object.entries(alanlar)) {
    if (v !== undefined && v !== null && v !== '') b[k] = v;
  }
  return true;
}

/**
 * İŞ YÜKÜNE KONACAK alanlar.
 *
 * ⚠️ Bağlamın TAMAMI kuyruğa yazılmıyor: iş yükü Redis'te duruyor ve orada
 *    gereksiz alan taşımak hem yer hem sızıntı yüzeyi. Yalnız zinciri
 *    birleştirmeye yarayanlar taşınıyor.
 */
export const TASINAN_ALANLAR = Object.freeze(['izlemId', 'workspaceId', 'tenantId', 'userId']);

/** Kuyruğa yazılacak küçük bağlam nesnesi (bağlam yoksa `{}`). */
export function tasinacakBaglam() {
  const b = depo.getStore();
  if (!b) return {};
  const cikti = {};
  for (const alan of TASINAN_ALANLAR) {
    if (b[alan]) cikti[alan] = b[alan];
  }
  return cikti;
}

/**
 * İş yükünden bağlamı geri kurar.
 *
 * ⚠️ İŞ YÜKÜ DE DIŞ VERİDİR: kuyruğa erişebilen biri (bu depoda Redis parolası
 *    08-18'de eklendi, öncesi parolasızdı) uydurma bir kimlik yazabilir.
 *    Bu yüzden kimlik yine `kimlikTemizle`den geçiyor; geçmezse yenisi üretilir.
 */
export function isBaglami(jobData = {}, ek = {}) {
  const kaynak = jobData?.izlem && typeof jobData.izlem === 'object' ? jobData.izlem : jobData;
  const b = { izlemId: kimlikTemizle(kaynak?.izlemId) || izlemKimligiUret() };
  for (const alan of TASINAN_ALANLAR) {
    if (alan === 'izlemId') continue;
    const v = kaynak?.[alan] ?? jobData?.[alan];
    if (typeof v === 'string' && v) b[alan] = v;
  }
  /* `ek`: işi işleyen tarafın bildiği ama iş yükünde olmayan alanlar
     (kuyruk adı, BullMQ iş kimliği, iş türü). */
  for (const [k, v] of Object.entries(ek || {})) {
    if (v !== undefined && v !== null && v !== '') b[k] = v;
  }
  return b;
}

export default {
  izlem,
  izlemId,
  izlemIle,
  izlemKimligiUret,
  kimlikTemizle,
  traceparentCoz,
  baglamEkle,
  tasinacakBaglam,
  isBaglami,
  TASINAN_ALANLAR,
};
