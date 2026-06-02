/**
 * LLM çıktısı için metin normalizasyon yardımcıları.
 *
 * - normalizeInline: tüm boşlukları tek boşluğa indirir (atıf/FAQ/tek-satır metin).
 * - normalizeMultiline: satır-İÇİ boşlukları sıkıştırır ama NEWLINE'ları KORUR
 *   (llms.txt gibi yapısal markdown çıktısı için — tek satıra inmesini önler).
 * - stripCodeFences: ```markdown ... ``` kod çitlerini soyar.
 */

/** Tek satır normalize (mevcut atıf davranışı). */
export function normalizeInline(s) {
  return String(s || '').replace(/\s+/g, ' ').trim();
}

/** Çok satırlı normalize: newline'ları korur, satır-içi fazlalığı temizler. */
export function normalizeMultiline(s) {
  return String(s || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n') // en fazla bir boş satır
    .trim();
}

/** ```markdown ... ``` / ``` ... ``` kod çitlerini soyar. */
export function stripCodeFences(s) {
  return String(s || '')
    .replace(/^\s*```(?:markdown|md)?[ \t]*\n?/i, '')
    .replace(/\n?```[ \t]*$/i, '')
    .trim();
}

export default { normalizeInline, normalizeMultiline, stripCodeFences };
