/**
 * CSV export (F1 — ajans) — metrik geçmişini dışa aktar.
 *
 * Ajanslar müşteri raporlaması için ham veriyi CSV ister. Tenant'ın TAM tarama
 * geçmişini (tarih/skor/görünürlük/alıntı/anılma + motor skorları) RFC4180-uyumlu
 * CSV'ye çevirir (UTF-8 BOM → Excel'de Türkçe karakterler doğru açılır).
 *
 * SAF: ağsız, DB'siz → kolay test.
 */

import { completeMetrics } from '../citation/measurement.js';

/** Tek alanı CSV-güvenli kaçırır (virgül/tırnak/yeni satır → çift tırnak). */
function field(value) {
  const s = value == null ? '' : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Başlık + satırları RFC4180 CSV'ye çevirir (BOM'lu — Excel TR uyumu). */
export function toCsv(headers, rows) {
  const head = (Array.isArray(headers) ? headers : []).map(field).join(',');
  const body = (Array.isArray(rows) ? rows : []).map((r) => (Array.isArray(r) ? r : []).map(field).join(',')).join('\r\n');
  return `﻿${head}\r\n${body}`;
}

/** Tenant metrik geçmişi → CSV (yalnız TAM taramalar; eski→yeni, trend okunsun diye). */
export function buildMetricsCsv(metrics) {
  const list = completeMetrics(Array.isArray(metrics) ? metrics : []).slice().reverse();
  const headers = ['Tarih', 'Skor', 'Görünürlük %', 'Alıntı %', 'Anılma %', 'Motor skorları'];
  const rows = list.map((m) => {
    const self = m.selfMentions || {};
    const byEngine = self.byEngine && typeof self.byEngine === 'object' ? self.byEngine : {};
    const engines = Object.entries(byEngine)
      .map(([id, stat]) => `${id}:${Math.round(Number(stat?.score) || 0)}`)
      .join('; ');
    return [
      m.scannedAt ? String(m.scannedAt).slice(0, 10) : '',
      Math.round(Number(m.score) || 0),
      Math.round((Number(self.visibilityRate) || 0) * 100),
      Math.round((Number(self.citationRate) || 0) * 100),
      Math.round((Number(self.mentionRate) || 0) * 100),
      engines,
    ];
  });
  return toCsv(headers, rows);
}

export default { toCsv, buildMetricsCsv };
