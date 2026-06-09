export const DEFAULT_MAX_HTML_BYTES = 4 * 1024 * 1024;

export function resolveMaxHtmlBytes(rawValue) {
  const value = Number(rawValue);
  if (!Number.isSafeInteger(value) || value < 64 * 1024 || value > 16 * 1024 * 1024) {
    return DEFAULT_MAX_HTML_BYTES;
  }
  return value;
}

export function assertHtmlWithinLimit(html, maxBytes) {
  if (Buffer.byteLength(String(html || '')) > maxBytes) {
    throw new Error('render HTML boyut sınırını aştı');
  }
}

export default { DEFAULT_MAX_HTML_BYTES, resolveMaxHtmlBytes, assertHtmlWithinLimit };
