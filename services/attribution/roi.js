/**
 * AI dönüşüm değeri / ROI hesaplayıcı (C — sonuç-ürünleştirme).
 *
 * A2'nin GERÇEK dönüşüm verisini (sayı/tür + gerçek sipariş değeri) satış-dostu bir
 * "₺ değer" tahminine çevirir: "AI'dan gelen dönüşümler ≈ ₺X değerinde, aylık ≈ ₺Y."
 * Form/arama/e-posta gibi parasal değeri olmayan dönüşümlere tür-bazlı VARSAYIM birim
 * değer uygulanır (kullanıcı kendi müşteri/lead değeriyle düzeltebilir); satın alma
 * türü gerçek sipariş değerini kullanır (varsayım yok).
 *
 * DÜRÜSTLÜK: parasal-olmayan dönüşüm değerleri AÇIKÇA "varsayım"; gerçek sipariş
 * değeri ayrı raporlanır. SAF: ağsız, DB'siz → kolay test.
 */

// Tür-bazlı varsayılan birim değer (TR, muhafazakâr). 'purchase' gerçek değeri kullanır.
const DEFAULT_VALUE = { form: 500, call: 500, email: 300, signup: 200, custom: 100, purchase: 0 };

/**
 * @param {{byType?:Array<{type,count}>, totalValue?:number}} conversions  getAiTrafficSummary.conversions
 * @param {{valuePerType?:object, windowDays?:number}} opts
 * @returns {{estimatedValue, realPurchaseValue, assumedValue, monthlyProjection, windowDays, lines, hasData}}
 */
export function computeAiRoi(conversions, { valuePerType = {}, windowDays = 30 } = {}) {
  const byType = Array.isArray(conversions?.byType) ? conversions.byType : [];
  const merged = { ...DEFAULT_VALUE, ...(valuePerType && typeof valuePerType === 'object' ? valuePerType : {}) };

  let assumedValue = 0;
  const lines = byType.map((t) => {
    const count = Number(t?.count) || 0;
    // satın alma = gerçek sipariş değeri (aşağıda realPurchaseValue); burada varsayım uygulanmaz.
    const unitValue = t?.type === 'purchase' ? 0 : Math.max(0, Number(merged[t?.type]) || 0);
    const value = unitValue * count;
    assumedValue += value;
    return { type: t?.type, count, unitValue, value: Math.round(value) };
  });

  const realPurchaseValue = Math.max(0, Number(conversions?.totalValue) || 0);
  const estimatedValue = Math.round(assumedValue + realPurchaseValue);
  const days = Number(windowDays) > 0 ? Number(windowDays) : 30;
  const monthlyProjection = Math.round((estimatedValue / days) * 30);

  return {
    estimatedValue,
    realPurchaseValue: Math.round(realPurchaseValue),
    assumedValue: Math.round(assumedValue),
    monthlyProjection,
    windowDays: days,
    lines,
    hasData: byType.length > 0,
  };
}

export default { computeAiRoi };
