/**
 * Grafın kendisi.
 *
 *   veriTopla → teshis ─┬─ (dallanma) → kolAnalizi → oneriYaz → elestir ─┬─ temiz → rapor → END
 *                       │                                ▲               │
 *                       └── dört koldan biri              └── duzelt ◄────┘  (en çok 2 düzeltme)
 *
 * ⚠️ DÖNGÜNÜN ÇIKIŞI VAR ve olmak zorunda: `elestir → duzelt → elestir` bir
 *    çevrim ve koşulsuz bırakılırsa sonsuza kadar döner. `tur` sayacı üst
 *    sınırı taşıyınca eleştiri hâlâ doluyken bile rapora geçiyoruz; ayrıca
 *    `recursionLimit` ikinci bir emniyet.
 *
 * ⚠️ Dallanma `addConditionalEdges` ile, `Command` ile DEĞİL. Command yalnız
 *    DİNAMİK kenar ekliyor; statik kenar da duruyor olsaydı iki düğüm birden
 *    çalışırdı. Burada dört kol birbirini dışlamalı.
 */

import { StateGraph, START, END } from '@langchain/langgraph';
import { Durum, type DurumT } from './durum.js';
import { veriTopla, teshis, kolAnalizi, oneriYaz, elestir, duzelt, rapor } from './dugumler.js';

/** Eleştiri boşsa bitir; doluysa düzelt, ama tur sınırını aşma. */
const EN_COK_TUR = 3; // 1 üretim + en çok 2 düzeltme

/* ⚠️⚠️ DÜĞÜM ADI DURUM ALANI ADIYLA AYNI OLAMAZ. Düğüm önce `rapor` idi ve
   durumda da `rapor` alanı var; LangGraph bunu çalışma zamanında reddediyor
   ("already being used as a state attribute"). `tsc` bunu GÖRMÜYOR, yalnız
   graf derlenirken patlıyor. Yeni düğüm eklerken durum alanlarına bak. */
function elestiriSonrasi(durum: DurumT): 'duzelt' | 'raporla' {
  if (!durum.elestiri) return 'raporla';
  if (durum.tur >= EN_COK_TUR) return 'raporla';
  return 'duzelt';
}

export const graf = new StateGraph(Durum)
  .addNode('veriTopla', veriTopla, { retryPolicy: { maxAttempts: 3, initialInterval: 1 } })
  .addNode('teshis', teshis)
  .addNode('kolAnalizi', kolAnalizi)
  .addNode('oneriYaz', oneriYaz)
  .addNode('elestir', elestir)
  .addNode('duzelt', duzelt)
  .addNode('raporla', rapor)
  .addEdge(START, 'veriTopla')
  .addEdge('veriTopla', 'teshis')
  .addEdge('teshis', 'kolAnalizi')
  .addEdge('kolAnalizi', 'oneriYaz')
  .addEdge('oneriYaz', 'elestir')
  .addConditionalEdges('elestir', elestiriSonrasi, ['duzelt', 'raporla'])
  .addEdge('duzelt', 'elestir')
  .addEdge('raporla', END)
  .compile();
