/**
 * Takılı kalmış iş kayıtlarını çözen operatör betiği (Redis kaybı sonrası).
 *
 * Mantığın tamamı ve gerekçeleri: `services/maintenance/takiliIsler.js`.
 * Burası yalnız kabuk arayüzü; iş mantığı burada DEĞİL ki nöbetçi testi onu
 * Redis'siz koşabilsin.
 *
 * Kullanım (VPS üzerinde):
 *   docker compose exec -T api node scripts/ops/takili-isleri-coz.js
 *   docker compose exec -T api node scripts/ops/takili-isleri-coz.js --uygula
 *   docker compose exec -T api node scripts/ops/takili-isleri-coz.js --saat 12 --uygula
 *
 * ⚠️ VARSAYILAN KURU KOŞU. `--uygula` verilmeden hiçbir şey yazılmıyor.
 *    Önce ne kapatacağını GÖR, sonra uygula.
 */
import 'dotenv/config';
import prisma from '../../services/db/prisma.js';
import { takiliIsleriCoz, VARSAYILAN_ESIK_SAAT, VARSAYILAN_TAVAN } from '../../services/maintenance/takiliIsler.js';

function argOku(ad, varsayilan) {
  const i = process.argv.indexOf(ad);
  if (i === -1) return varsayilan;
  const d = Number(process.argv[i + 1]);
  return Number.isFinite(d) && d > 0 ? d : varsayilan;
}

const uygula = process.argv.includes('--uygula');
const esikSaat = argOku('--saat', VARSAYILAN_ESIK_SAAT);
/* ⚠️ TAVAN AYARLANABİLİR OLMALI (2026-08-22 denetim bulgusu). Sabit 500'dü ve
   CLI'da seçenek yoktu; Redis kaybı senaryosunda birikim tavanı aşabiliyor. */
const tavan = argOku('--tavan', VARSAYILAN_TAVAN);

const sonuc = await takiliIsleriCoz({ esikSaat, uygula, tavan, db: prisma });

console.log(`Eşik: ${esikSaat} saat  ·  Kip: ${uygula ? 'UYGULA' : 'KURU KOŞU (yazma yok)'}`);
console.log(`Takılı iş kaydı: ${sonuc.bulunan}${sonuc.bulunan >= tavan ? `  (TAVAN ${tavan})` : ''}`);
/* ⚠️⚠️ TAVAN DOLDUYSA AÇIKÇA SÖYLE. Hem `bulunan` hem `kapatilan` tavanla
   sınırlı; operatör "Kapatılan: 500 / 500" görüp işin BİTTİĞİNİ sanıyordu.
   Sessiz kırpma, bu denetimde tekrar eden en pahalı sınıf. */
if (sonuc.bulunan >= tavan) {
  console.log(`  ⚠️ Tavan doldu: daha fazla takılı kayıt olabilir. Bitene kadar TEKRAR çalıştır`);
  console.log('     (ya da --tavan ile yükselt).');
}

if (sonuc.bulunan === 0) {
  console.log('Takılı kayıt yok.');
} else {
  console.log('\nTüre göre:');
  for (const [tur, n] of Object.entries(sonuc.tureGore).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${tur.padEnd(18)} ${n}`);
  }
  console.log('\nEn eski 10:');
  for (const k of sonuc.kayitlar.slice(0, 10)) {
    const yas = Math.round((Date.now() - new Date(k.updatedAt).getTime()) / 3600000);
    console.log(`  ${k.jobType.padEnd(16)} ${String(k.context || '-').padEnd(26)} ${yas} sa  tenant=${k.tenantId || '-'}`);
  }
  if (uygula) {
    console.log(`\nKapatılan: ${sonuc.kapatilan} / ${sonuc.bulunan}`);
    /* ⚠️ Fark sıfırdan büyükse yarış var demektir (worker aynı anda bitirmiş);
       bu bir HATA DEĞİL, koşullu güncellemenin çalıştığının işareti. */
    if (sonuc.kapatilan !== sonuc.bulunan) {
      console.log('  (aradaki fark: bu sırada worker tarafından bitirilen kayıtlar; dokunulmadı)');
    }
    console.log('\nBundan sonra:');
    console.log('  · Zamanlanmış taramalar bir sonraki nöbette kendiliğinden yeniden açılır.');
    console.log('  · Elle başlatılan işler kullanıcı tarafından tekrar tetiklenebilir.');
  } else {
    console.log('\nUygulamak için: --uygula');
  }
}

await prisma.$disconnect().catch(() => {});
