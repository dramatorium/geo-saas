/**
 * Komut satırı girişi.
 *
 *   npm run ajan                 → portföydeki ilk siteyi analiz eder
 *   npm run ajan -- <tenantId>   → belirli bir siteyi analiz eder
 *   npm run ajan -- --liste      → sitelerin listesini basar, analiz yapmaz
 */

import 'dotenv/config';
import { graf } from './graf.js';
import { girisYap, portfoy } from './okami.js';

const GEREKLI = ['OKAMI_API_URL', 'OKAMI_EPOSTA', 'OKAMI_PAROLA', 'ANTHROPIC_API_KEY'];

async function main() {
  const eksik = GEREKLI.filter((k) => !process.env[k]);
  if (eksik.length) {
    console.error(`Eksik ortam değişkeni: ${eksik.join(', ')}\n.env.example dosyasını .env olarak kopyalayıp doldur.`);
    process.exit(1);
  }

  await girisYap(process.env.OKAMI_EPOSTA!, process.env.OKAMI_PAROLA!);

  const argv = process.argv.slice(2);
  const { tenants } = await portfoy();
  if (!tenants?.length) {
    console.error('Bu hesapta hiç site yok.');
    process.exit(1);
  }

  if (argv.includes('--liste')) {
    for (const t of tenants) console.log(`${t.id}\t${t.url || t.name}`);
    return;
  }

  const hedef = argv[0] ? tenants.find((t: any) => t.id === argv[0] || t.slug === argv[0]) : tenants[0];
  if (!hedef) {
    console.error(`Site bulunamadı: ${argv[0]}. --liste ile mevcutları gör.`);
    process.exit(1);
  }

  console.error(`Analiz ediliyor: ${hedef.url || hedef.name} (${hedef.id})\n`);

  /* ⚠️ `updates` akışı: her düğüm bitince ne değiştiğini yazdırıyoruz. Ajan
     dakikalarca çalışabildiği için sessiz beklemek kötü bir deneyim, ve
     hangi kolda takıldığını görmenin başka yolu yok. */
  let son: any = null;
  for await (const parca of await graf.stream(
    { tenantId: hedef.id, tenantAdi: hedef.url || hedef.name || '' },
    { streamMode: 'updates', recursionLimit: 25 }
  )) {
    for (const [dugum, guncelleme] of Object.entries(parca as Record<string, any>)) {
      if (dugum === 'teshis') console.error(`  teşhis: ${guncelleme.darbogaz} — ${guncelleme.teshisGerekce}`);
      else if (dugum === 'kolAnalizi') console.error(`  ${guncelleme.bulgular.length} bulgu`);
      else if (dugum === 'elestir') console.error(guncelleme.elestiri ? '  eleştiri var, düzeltiliyor' : '  eleştiri temiz');
      else console.error(`  ${dugum} tamam`);
      if (guncelleme.rapor) son = guncelleme.rapor;
    }
  }

  /* Rapor stdout'a, ilerleme stderr'e: `npm run ajan > rapor.md` çalışsın. */
  console.log(son ?? 'Rapor üretilemedi.');
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
