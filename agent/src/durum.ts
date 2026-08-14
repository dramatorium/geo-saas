/**
 * Grafın paylaşılan durumu.
 *
 * ⚠️ HAM VERİYİ SAKLA, PROMPT'U DÜĞÜMÜN İÇİNDE KUR. Durumda biçimlenmiş metin
 *    tutmak, aynı veriyi farklı açıdan okuyan ikinci bir düğüm eklemeyi
 *    imkânsızlaştırıyor (LangGraph'ın kendi tavsiyesi de bu).
 *
 * ⚠️ `bulgular` REDÜKTÖRLÜ, gerisi değil. Redüktörsüz bir dizi alanına iki
 *    düğüm yazarsa İKİNCİSİ BİRİNCİYİ SİLER, sessizce. Teşhis kolları
 *    paralel çalışabildiği için bu alan birikimli olmak zorunda.
 */

import { StateSchema, ReducedValue } from '@langchain/langgraph';
import { z } from 'zod';

export const DARBOGAZLAR = ['yapisal', 'icerik', 'tarayici', 'otorite'] as const;
export type Darbogaz = (typeof DARBOGAZLAR)[number];

export const Bulgu = z.object({
  kol: z.string(),
  baslik: z.string(),
  gozlem: z.string(),
  onem: z.enum(['yuksek', 'orta', 'dusuk']),
});
export type BulguT = z.infer<typeof Bulgu>;

export const Durum = new StateSchema({
  /* Girdi */
  tenantId: z.string(),
  tenantAdi: z.string().default(''),

  /* Toplanan ham veri (uç adı -> yanıt ya da hata) */
  veri: z.record(z.string(), z.any()).default(() => ({})),
  eksikUclar: z.array(z.string()).default(() => []),

  /* Teşhis */
  darbogaz: z.string().default(''),
  teshisGerekce: z.string().default(''),

  /* Kol çıktıları — paralel yazılabildiği için birikimli */
  bulgular: new ReducedValue(
    z.array(Bulgu).default(() => []),
    { reducer: (mevcut: BulguT[], yeni: BulguT[]) => mevcut.concat(yeni) }
  ),

  /* Üret, incele, düzelt döngüsü */
  taslak: z.string().default(''),
  elestiri: z.string().default(''),
  tur: z.number().default(0),

  rapor: z.string().default(''),
});

export type DurumT = typeof Durum.State;
