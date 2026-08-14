/**
 * Grafın düğümleri.
 *
 * ⚠️⚠️ MODEL VE max_tokens: Claude Opus 5'te DÜŞÜNME VARSAYILAN OLARAK AÇIK ve
 *    `max_tokens` düşünme ile yanıt metnini BİRLİKTE sınırlıyor. Yani eski bir
 *    modelden taşınan dar bir `maxTokens` cevabı ortasından keser. Bu yüzden
 *    değer bilerek geniş (16000); düşürmeden önce çıktının kesilmediğini ölç.
 *
 * ⚠️ Bu ajan ÖNERİYOR, UYGULAMIYOR. Hiçbir düğüm yazma ucu çağırmıyor, içerik
 *    yayınlamıyor, müşterinin sitesine dokunmuyor. Yayın kapısı yok çünkü
 *    olmaması bilinçli bir karar (kullanıcı: "öneri ajanı olsun").
 */

import { ChatAnthropic } from '@langchain/anthropic';
import { z } from 'zod';
import { Bulgu, DARBOGAZLAR, type BulguT, type DurumT } from './durum.js';
import * as okami from './okami.js';

const MODEL = process.env.OKAMI_AJAN_MODEL || 'claude-opus-5';

function llm() {
  return new ChatAnthropic({ model: MODEL, maxTokens: 16000 });
}

/** Ham veriyi prompt'a girecek boyuta indirir; JSON'un tamamını modele yığmak bağlamı israf ediyor. */
function ozet(veri: unknown, sinir = 6000): string {
  const metin = JSON.stringify(veri, null, 1);
  return metin.length <= sinir ? metin : `${metin.slice(0, sinir)}\n…(kısaltıldı)`;
}

/* ═══════════ 1. VERİ TOPLAMA ═══════════ */

export async function veriTopla(durum: DurumT) {
  const id = durum.tenantId;
  const sonuclar = await Promise.all([
    okami.yumusak('tenant', () => okami.tenantDetay(id)),
    okami.yumusak('icgoru', () => okami.icgoru(id)),
    okami.yumusak('sorgular', () => okami.sorgular(id)),
    okami.yumusak('robots', () => okami.robotsDenetimi(id)),
    okami.yumusak('aiTarayicilar', () => okami.aiTarayicilar(id)),
    okami.yumusak('dizin', () => okami.dizinVarligi(id)),
    okami.yumusak('rakipSeo', () => okami.rakipSeo(id)),
    okami.yumusak('varlik', () => okami.varlikDenetimi(id)),
  ]);

  const veri: Record<string, unknown> = {};
  const eksik: string[] = [];
  for (const s of sonuclar) {
    if (s.veri !== null) veri[s.ad] = s.veri;
    else eksik.push(`${s.ad}: ${s.hata}`);
  }

  const tenant = veri.tenant as any;
  return {
    veri,
    eksikUclar: eksik,
    tenantAdi: tenant?.name || tenant?.url || durum.tenantAdi || durum.tenantId,
  };
}

/* ═══════════ 2. TEŞHİS (dallanma noktası) ═══════════ */

const TeshisSemasi = z.object({
  darbogaz: z.enum(DARBOGAZLAR),
  gerekce: z.string().describe('Bu darboğazı neden seçtiğin, verideki somut sayıya dayanarak'),
});

export async function teshis(durum: DurumT) {
  const model = llm().withStructuredOutput(TeshisSemasi, { name: 'teshis' });

  const sonuc = await model.invoke([
    {
      role: 'system',
      content: [
        'Sen bir GEO (Generative Engine Optimization) analistisin. Bir işletmenin AI motorlarında',
        'neden alıntılanmadığını teşhis ediyorsun. Dört olası darboğazdan EN BASKIN olanı seç:',
        '',
        '- yapisal : sitede yapısal veri (JSON-LD, llms.txt) yok ya da eksik/yanlış; motor içeriği',
        '            anlıyor ama varlığı (entity) çözemiyor.',
        '- icerik  : yapı yerinde ama cevabı taşıyan içerik yok; rakipler o sorguya cevap veren',
        '            sayfalara sahip, işletme değil.',
        '- tarayici: AI botları siteye erişemiyor (robots.txt engeli, 403, JS-only render).',
        '            Bu varsa neredeyse her zaman baskın olan budur, çünkü diğerlerini anlamsızlaştırır.',
        '- otorite : site taranıyor ve içerik var, ama motor başka kaynaklara (dizinler, üçüncü',
        '            taraf listeler) güveniyor; site dışı varlık zayıf.',
        '',
        'Kural: veride olmayan bir şeyi varsayma. Bir uç eksikse bunu gerekçende söyle.',
        'Türkçe yaz. Uzun tire (—) kullanma.',
      ].join('\n'),
    },
    {
      role: 'user',
      content: [
        `İşletme: ${durum.tenantAdi}`,
        durum.eksikUclar.length ? `\nÇEKİLEMEYEN UÇLAR:\n${durum.eksikUclar.join('\n')}` : '',
        `\nTARAYICI ERİŞİMİ:\n${ozet(durum.veri.robots ?? durum.veri.aiTarayicilar, 2500)}`,
        `\nGÖRÜNÜRLÜK VE SORGULAR:\n${ozet(durum.veri.icgoru, 6000)}`,
        `\nYAPISAL SİNYAL:\n${ozet(durum.veri.varlik ?? durum.veri.tenant, 2500)}`,
        `\nSİTE DIŞI VARLIK:\n${ozet(durum.veri.dizin, 2000)}`,
      ].join('\n'),
    },
  ]);

  return { darbogaz: sonuc.darbogaz, teshisGerekce: sonuc.gerekce };
}

/* ═══════════ 3. TEŞHİS KOLLARI ═══════════ */

const KOL_TALIMATI: Record<string, { odak: string; kaynaklar: string[] }> = {
  yapisal: {
    odak: 'Hangi şema tipi eksik, hangi alan yanlış doldurulmuş, llms.txt var mı ve işe yarar mı.',
    kaynaklar: ['varlik', 'tenant', 'icgoru'],
  },
  icerik: {
    odak: 'Hangi sorguda görünmüyor, o cevapta kim alıntılanıyor, rakibin sayfasında olup bizde olmayan ne var.',
    kaynaklar: ['icgoru', 'sorgular', 'rakipSeo'],
  },
  tarayici: {
    odak: 'Hangi bot hangi yolda engelleniyor, engel robots.txt mi sunucu mu, hangi sayfalar etkileniyor.',
    kaynaklar: ['robots', 'aiTarayicilar', 'tenant'],
  },
  otorite: {
    odak: 'Hangi dizinde yokuz, rakip hangi üçüncü taraf kaynaklarda görünüyor, motor hangi kaynağa güveniyor.',
    kaynaklar: ['dizin', 'rakipSeo', 'icgoru'],
  },
};

const BulgularSemasi = z.object({ bulgular: z.array(Bulgu).min(1).max(6) });

export async function kolAnalizi(durum: DurumT) {
  const kol = durum.darbogaz;
  const talimat = KOL_TALIMATI[kol];
  const model = llm().withStructuredOutput(BulgularSemasi, { name: 'bulgular' });

  const ilgiliVeri = Object.fromEntries(
    talimat.kaynaklar.map((k) => [k, durum.veri[k] ?? null])
  );

  const sonuc = await model.invoke([
    {
      role: 'system',
      content: [
        `Teşhis "${kol}" çıktı. Şimdi YALNIZ bu kola derinlemesine bak.`,
        `Odak: ${talimat.odak}`,
        '',
        'Her bulgu SOMUT olmalı: hangi sayfa, hangi sorgu, hangi bot, hangi alan.',
        '"İçerik geliştirilmeli" gibi bir cümle bulgu değildir, dolgudur.',
        'Veride yoksa uydurma; emin değilsen bunu gözlemin içinde söyle.',
        'Türkçe yaz. Uzun tire (—) kullanma. "Kanıt" kelimesini kullanma.',
      ].join('\n'),
    },
    {
      role: 'user',
      content: `İşletme: ${durum.tenantAdi}\nTeşhis gerekçesi: ${durum.teshisGerekce}\n\nVERİ:\n${ozet(ilgiliVeri, 12000)}`,
    },
  ]);

  return { bulgular: sonuc.bulgular.map((b: BulguT) => ({ ...b, kol })) };
}

/* ═══════════ 4. ÜRET → İNCELE → DÜZELT ═══════════ */

export async function oneriYaz(durum: DurumT) {
  const yanit = await llm().invoke([
    {
      role: 'system',
      content: [
        'Bulguları müşterinin okuyacağı bir öneri listesine çevir.',
        '',
        'Her öneri şunu taşımalı: NE yapılacak, NEDEN (hangi bulguya dayanıyor), ve',
        'İŞE YARADIĞI NASIL ÖLÇÜLÜR (hangi sorguda hangi değişikliği bekliyoruz).',
        'En çok 3 öneri. Etkisi en büyük olan en üstte.',
        '',
        'Bu bir öneri raporu, uygulama değil: "şunu yayınladık" deme, "şunu öner" de.',
        'Türkçe, sade, satış dili yok. Uzun tire (—) kullanma. "Kanıt" kelimesini kullanma.',
      ].join('\n'),
    },
    {
      role: 'user',
      content: `İşletme: ${durum.tenantAdi}\nDarboğaz: ${durum.darbogaz}\n\nBULGULAR:\n${ozet(durum.bulgular, 8000)}`,
    },
  ]);

  return { taslak: String(yanit.content), tur: durum.tur + 1 };
}

const ElestiriSemasi = z.object({
  yeterli: z.boolean().describe('Taslak müşteriye gösterilebilir mi'),
  sorunlar: z.array(z.string()).describe('Somut kusurlar; yeterliyse boş dizi'),
});

export async function elestir(durum: DurumT) {
  /* ⚠️ ÜRETENDEN AYRI BİR ÇAĞRI, bilerek. Aynı bağlamda "kendini kontrol et"
     demek zayıf bir denetim; ayrı bir tur, taslağa bulgularla birlikte
     yeniden bakıyor. Bu, Claude Code takımındaki üret-incele-düzelt
     zincirinin aynısı (.claude/agents/okami-denetci.md). */
  const model = llm().withStructuredOutput(ElestiriSemasi, { name: 'elestiri' });

  const sonuc = await model.invoke([
    {
      role: 'system',
      content: [
        'Bu öneri taslağını ÇÜRÜTMEYE çalış. Onaylamak değil.',
        'Şunlara bak:',
        '- Verinin desteklemediği bir iddia var mı (bulgularda olmayan bir sayı, uydurma bir rakip).',
        '- Öneri somut mu, yoksa "içeriği güçlendirin" gibi dolgu mu.',
        '- Ölçüm adımı gerçekten ölçülebilir mi.',
        '- Darboğazla alakasız bir öneri sızmış mı.',
        'Sorun bulamazsan yeterli=true de ve sorunlar boş kalsın; nezaket için sorun uydurma.',
        'Türkçe yaz.',
      ].join('\n'),
    },
    { role: 'user', content: `BULGULAR:\n${ozet(durum.bulgular, 6000)}\n\nTASLAK:\n${durum.taslak}` },
  ]);

  return { elestiri: sonuc.yeterli ? '' : sonuc.sorunlar.join('\n- ') };
}

export async function duzelt(durum: DurumT) {
  const yanit = await llm().invoke([
    { role: 'system', content: 'Aşağıdaki eleştiriyi gider ve taslağı yeniden yaz. Yalnız düzeltilmiş metni döndür.' },
    { role: 'user', content: `ELEŞTİRİ:\n- ${durum.elestiri}\n\nTASLAK:\n${durum.taslak}\n\nBULGULAR:\n${ozet(durum.bulgular, 6000)}` },
  ]);
  return { taslak: String(yanit.content), tur: durum.tur + 1 };
}

export async function rapor(durum: DurumT) {
  const baslik = [
    `# ${durum.tenantAdi} — GEO teşhis ve öneri`,
    '',
    `**Darboğaz:** ${durum.darbogaz}`,
    `**Gerekçe:** ${durum.teshisGerekce}`,
    durum.eksikUclar.length
      ? `\n> Şu veriler çekilemedi, teşhis eksik veriyle yapıldı:\n> - ${durum.eksikUclar.join('\n> - ')}`
      : '',
    '',
    '## Öneriler',
    '',
    durum.taslak,
    '',
    '## Dayandığı bulgular',
    '',
    ...durum.bulgular.map((b: BulguT) => `- **[${b.onem}] ${b.baslik}** — ${b.gozlem}`),
  ].join('\n');

  return { rapor: baslik };
}
