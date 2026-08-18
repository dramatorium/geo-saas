/**
 * KALAN BAĞIMLILIK AÇIKLARININ BİZE ULAŞMADIĞINI KİLİTLER.
 *
 * ⚠️⚠️ NEDEN VAR (08-18). `npm audit --omit=dev` iki YÜKSEK bulgu bırakıyor ve
 *    ikisi de sürüm yükselterek kapanmıyor:
 *
 *    1) `nodemailer` (GHSA-p6gq-j5cr-w38f): `raw` seçeneği
 *       `disableFileAccess`/`disableUrlAccess` korumalarını atlatıyor, keyfi
 *       dosya okuma ve tam-yanıt SSRF veriyor. Düzeltme 9.0.5, MAJOR sürüm.
 *       BİZ `raw` KULLANMIYORUZ, yalnız metin/HTML gövde gönderiyoruz.
 *
 *    2) `prisma` → `@prisma/config` → `deepmerge-ts` (<8, yığın tükenmesi):
 *       `@prisma/config@latest` HÂLÂ `deepmerge-ts@7.1.5`e bağlı, yani yukarı
 *       akışta düzeltme yok. Kullanım noktası Prisma YAPILANDIRMA dosyasının
 *       okunması; saldırgan girdisi değil, bizim dosyamız (ki `prisma.config.*`
 *       diye bir dosyamız zaten yok).
 *
 * ⚠️⚠️ BU DOSYA "GÖRMEZDEN GELİYORUZ" DEMİYOR, "ULAŞILAMIYOR" DİYOR ve o iddiayı
 *    ÖLÇÜYOR. Fark önemli: biri bir gün `raw` kullanmaya başlarsa değerlendirme
 *    çürür ve bunu fark etmenin başka yolu yok, çünkü `npm audit` sayısı zaten
 *    o gün de aynı görünecek. Test düşerse ya kullanımdan vazgeç ya nodemailer'ı
 *    yükselt.
 *
 * ⚠️ Ulaşılabilir olan açıklar (axios, undici) `npm audit fix` ile KAPATILDI;
 *    bu dosya onları kapsamıyor, onlar sürümle çözüldü.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const KOK = fileURLToPath(new URL('../../', import.meta.url));
const ATLA = new Set(['node_modules', '.git', '.next', 'dist', 'coverage', '.claude']);

/** Depodaki tüm JS kaynakları (bağımlılıklar hariç). */
function kaynakDosyalari(dizin = KOK, birikim = []) {
  for (const ad of readdirSync(dizin)) {
    if (ATLA.has(ad)) continue;
    const yol = `${dizin}/${ad}`;
    let bilgi;
    try { bilgi = statSync(yol); } catch { continue; }
    if (bilgi.isDirectory()) kaynakDosyalari(yol, birikim);
    else if (/\.(js|mjs|ts|tsx)$/.test(ad)) birikim.push(yol);
  }
  return birikim;
}

test('⚠️⚠️ NODEMAILER: `raw` secenegi HICBIR YERDE kullanilmiyor', () => {
  /* Açığın tek giriş kapısı bu seçenek. Kullanılmaya başlanırsa keyfi dosya
     okuma ve SSRF yüzeyi açılır ve o gün nodemailer'ı 9.x'e yükseltmek
     ZORUNLU hâle gelir. */
  const suphe = [];
  /* ⚠️ BU DOSYA TARAMADAN ÇIKARILIYOR: aradığı deseni ve `nodemailer`
     kelimesini kendi içinde taşıyor, yani kendini yakalıyordu. Hariç tutma
     TEK dosyayla sınırlı; deseni gevşetip yanlış pozitifi susturmak, gerçek
     kullanımı da gizlerdi. */
  /* ⚠️ Tam yol karşılaştırması TUTMUYOR: `KOK` sonda eğik çizgiyle bitiyor ve
     tarama yolları çift eğik çizgi taşıyor. Dosya adıyla karşılaştırmak
     yeterli ve kırılgan değil. */
  const kendiAdi = 'bagimlilik-erisilebilirligi.test.js';
  for (const yol of kaynakDosyalari()) {
    if (yol.endsWith(kendiAdi)) continue;
    const metin = readFileSync(yol, 'utf8');
    /* `sendMail`/`buildMailOptions` çevresinde `raw:` alanı arıyoruz. Düz
       `raw` kelimesi (ör. `rawPayload`) yanlış pozitif üretmesin diye alan
       yazımı aranıyor. */
    if (/\braw\s*:/.test(metin) && /(sendMail|nodemailer|mailOptions)/.test(metin)) {
      suphe.push(yol.replace(KOK, ''));
    }
  }
  assert.deepEqual(suphe, [], `nodemailer \`raw\` kullanimi: ${suphe.join(', ')}`);
});

test('⚠️ NODEMAILER: dosya/URL eki gonderilmiyor', () => {
  /* `attachments` da aynı korumaların konusu. Kullanılmıyorsa açığın ikinci
     yüzeyi de kapalı. */
  const posta = readFileSync(new URL('../../services/mailer.js', import.meta.url), 'utf8');
  assert.ok(!/attachments\s*:/.test(posta), 'mailer ek gonderiyor; nodemailer degerlendirmesi yenilenmeli');
});

test('⚠️ PRISMA: yapilandirma dosyasi YOK (deepmerge-ts yuzeyi kapali)', () => {
  /* `deepmerge-ts` açığı `@prisma/config`in yapılandırma birleştirmesinde.
     Dosya yoksa o kod yolu hiç koşmuyor; olsa bile içeriği BİZİM, saldırganın
     değil. Dosya eklenirse değerlendirme yenilenmeli. */
  const kokDosyalari = readdirSync(KOK);
  const yapilandirma = kokDosyalari.filter((ad) => /^prisma\.config\./.test(ad));
  assert.deepEqual(yapilandirma, [], `prisma yapilandirma dosyasi eklenmis: ${yapilandirma.join(', ')}`);
});

test('ON KOSUL: tarama gercekten kaynak goruyor', () => {
  /* Yukarıdaki iki taramanın sahte geçmediğini ölçüyor: dosya listesi boş
     dönseydi hepsi yeşil kalırdı. */
  const dosyalar = kaynakDosyalari();
  assert.ok(dosyalar.length > 100, `tarama yalniz ${dosyalar.length} dosya gordu, desen bozulmus olabilir`);
  assert.ok(
    dosyalar.some((y) => y.endsWith('/services/mailer.js')),
    'mailer.js taramaya girmemis',
  );
});
