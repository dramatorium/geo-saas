/**
 * HOŞ GELDİN E-POSTASI: VAR OLAN KULLANICILARA TOPLU GÖNDERİM (2026-09-15).
 *
 *   docker compose exec -T api node scripts/ops/hosgeldin-toplu.js
 *   docker compose exec -T api node scripts/ops/hosgeldin-toplu.js --uygula
 *   docker compose exec -T api node scripts/ops/hosgeldin-toplu.js --uygula --tavan 300 --bekle 3000
 *   docker compose exec -T api node scripts/ops/hosgeldin-toplu.js --dogrulanmamis
 *
 * ⚠️⚠️ VARSAYILAN KURU KOŞU. Gönderilen e-posta geri alınamaz. Kuru koşu kaç
 *    kişiye gideceğini ve maskeli örnek adresleri gösterir; `--uygula` olmadan
 *    hiçbir şey gönderilmez.
 * ⚠️ TEKRAR ÇALIŞTIRMAK GÜVENLİ. Gönderilenler `User.hosgeldinGonderildiAt` ile
 *    işaretleniyor; ikinci tur yalnız kalanları alır. Tavan dolduysa betik bunu
 *    söyler, bitene kadar tekrar çalıştır.
 * ⚠️ DOĞRULANMAMIŞ ADRESLER VARSAYILANDA DIŞARIDA. Yazım hatalı ya da sahte
 *    adreslere gönderim geri döner ve alan adının itibarını düşürür.
 * ⚠️ BEKLEME. SMTP sağlayıcısı saatlik gönderim sınırı koyuyor; iki e-posta
 *    arası varsayılan 2 sn. Arka arkaya 5 hata gelirse betik durur.
 * Kuralların tamamı `services/email/hosgeldin.js`te.
 */

import 'dotenv/config';
import env from '../../config/env.js';
import prisma from '../../services/db/prisma.js';
import { isMailConfigured, missingMailConfig, varsayilanYanitAdresi } from '../../services/mailer.js';
import {
  hosgeldinToplu, TOPLU_TAVAN, TOPLU_BEKLEME_MS, MEKTUP_GONDEREN_ADI, SUPURME_PENCERESI_GUN, MEVCUT_ESIGI_GUN,
} from '../../services/email/hosgeldin.js';

function sayiOku(ad, varsayilan, { sifirOlur = false } = {}) {
  const i = process.argv.indexOf(ad);
  if (i === -1) return varsayilan;
  const d = Number(process.argv[i + 1]);
  if (!Number.isFinite(d)) return varsayilan;
  return d > 0 || (sifirOlur && d === 0) ? d : varsayilan;
}

const uygula = process.argv.includes('--uygula');
const dogrulanmamisDahil = process.argv.includes('--dogrulanmamis');
const tavan = sayiOku('--tavan', TOPLU_TAVAN);
const beklemeMs = sayiOku('--bekle', TOPLU_BEKLEME_MS, { sifirOlur: true });

console.log(`Kip: ${uygula ? 'UYGULA (e-posta gönderilecek)' : 'KURU KOŞU (gönderim yok)'}`);
/* ⚠️ Gönderen satırı mektubun GERÇEK gönderen adını basıyor (09-16 denetimi):
   ekranda `MAIL_FROM_NAME` görünüp mektubun kurucu adıyla gitmesi yanıltıcıydı. */
console.log(`Gönderen: ${MEKTUP_GONDEREN_ADI} <${env.MAIL_FROM || 'MAIL_FROM YOK'}>  ·  Yanıtlar: ${varsayilanYanitAdresi() || 'YOK'}`);
/* ⚠️ Nöbet kapalıyken "onlara nöbet gönderiyor" demek yanlış olurdu (09-16 doğrulama bulgusu). */
console.log(env.HOSGELDIN_EPOSTASI === 'false'
  ? `Kapsam dışı: son ${SUPURME_PENCERESI_GUN} günde açılan hesaplar. ⚠️ Nöbet KAPALI (HOSGELDIN_EPOSTASI=false): bu hesaplara şu an hiçbir yol göndermiyor; ${SUPURME_PENCERESI_GUN} günü doldurunca bu betiğin kapsamına girerler.`
  : `Kapsam dışı: son ${SUPURME_PENCERESI_GUN} günde açılan hesaplar (onlara nöbet kayıttan 1 saat sonra gönderiyor)`);
console.log(`Konu: ${MEVCUT_ESIGI_GUN} günden eski hesaplara "Okami’den kısa bir not", daha yenilere "Okami’ye hoş geldiniz"`);
console.log(`Kapsam: ${dogrulanmamisDahil ? 'doğrulanmış + doğrulanmamış' : 'yalnız doğrulanmış adresler'}  ·  Tavan: ${tavan}  ·  Bekleme: ${beklemeMs} ms`);

if (uygula && !isMailConfigured()) {
  console.log(`\nSMTP yapılandırılmamış, eksik: ${missingMailConfig().join(', ')}. Hiçbir şey gönderilmedi.`);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
}

const sonuc = await hosgeldinToplu({ db: prisma, uygula, tavan, beklemeMs, dogrulanmamisDahil });

console.log(`\nBekleyen (doğrulanmış): ${sonuc.dogrulanmisBekleyen}`);
console.log(`Bekleyen (doğrulanmamış): ${sonuc.dogrulanmamisBekleyen}${dogrulanmamisDahil ? '' : '  (dahil değil)'}`);
console.log(`Bu turda seçilen: ${sonuc.secilen}${sonuc.tavanDoldu ? `  (TAVAN ${tavan})` : ''}`);

if (!uygula) {
  if (sonuc.ornek.length) console.log(`Örnek alıcılar: ${sonuc.ornek.join(', ')}`);
  console.log(`\n--- ${MEVCUT_ESIGI_GUN} günden eski hesaba gidecek mektup (örnek, kişisel paragrafsız) ---`);
  console.log(`Konu: ${sonuc.ornekKonu}\n\n${sonuc.ornekMetin}\n---`);
  console.log('\nGöndermek için: --uygula');
} else {
  console.log(`Gönderilen: ${sonuc.gonderilen}  ·  Atlanan: ${sonuc.atlanan}  ·  Başarısız: ${sonuc.basarisiz}`);
  if (sonuc.durduruldu) {
    console.log(`⚠️ Durduruldu: ${sonuc.durduruldu}`);
    process.exitCode = 1;
  }
  /* ⚠️ TAVAN DOLDUYSA AÇIKÇA SÖYLE: "Gönderilen: 100" görüp işin bittiğini
     sanmak, `takili-isleri-coz.js`te yaşanan aynı sessiz kırpma hatası olurdu. */
  if (sonuc.tavanDoldu && !sonuc.durduruldu) {
    console.log('⚠️ Tavan doldu: bekleyen kullanıcı kalmış olabilir. Bitene kadar TEKRAR çalıştır.');
  }
}

await prisma.$disconnect().catch(() => {});
