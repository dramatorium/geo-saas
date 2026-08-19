/**
 * KAMUYA AÇIK DOSYALAR: `robots.txt` ve `llms.txt`.
 *
 * ⚠️⚠️ İKİSİ DE HERKESE AÇIK VE TAM OLARAK AI TARAYICILARININ OKUDUĞU DOSYALAR.
 *    `robots.txt` 183 satırdı ve 74'ü iç mühendislik yorumuydu: denetim bulgu
 *    tarihleri, dosya boyutları, karar geçmişi, "şu bir zamanlar açıktı" gibi
 *    notlar. Kullanıcı bildirdi ("profesyonel gözükmüyor"). Gerekçeler değerli
 *    ama yeri depo (`brain/CONTEXT.md`), yayına çıkan artefakt değil.
 *
 * ⚠️⚠️ `llms.txt`te İKİ YANLIŞ İDDİA VARDI ve bu ürünün tezine ters:
 *      · "SEO Danışmanlığı … tüm rakipler"  → gerçekte site başına 3 rakip,
 *        yani üç paketin EN KISITLISI.
 *      · "Kurumsal Danışmanlık — çok siteli" → gerçekte 3 site, diğer ikisiyle
 *        AYNI; farkı günlük tarama.
 *    Dürüst ölçüm satan bir ürünün, AI motorlarının okuduğu dosyada yanlış
 *    kapsam ilan etmesi en pahalı hata türü.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BILLING_PACKAGES, getPaketLimitleri, getPlanLimits } from '../config/plans.js';

const ROBOTS = readFileSync(new URL('../public/robots.txt', import.meta.url), 'utf8');
const LLMS = readFileSync(new URL('../public/llms.txt', import.meta.url), 'utf8');

test('⚠️⚠️ robots.txt İÇ NOT taşımıyor', () => {
  const yorum = ROBOTS.split('\n').filter((l) => l.trim().startsWith('#'));
  assert.ok(
    yorum.length <= 8,
    `robots.txt ${yorum.length} yorum satırı taşıyor. Bu dosya herkese açık; `
    + 'gerekçeler `brain/CONTEXT.md`e ait, yayına çıkan artefakta değil.',
  );
  /* İç dile ait izler: tarih damgası, denetim bulgusu, dosya boyutu. */
  for (const desen of [/\d{2}-\d{2} denetim/, /KB\b/, /ÖLÇÜLDÜ/, /⚠️/]) {
    assert.ok(!desen.test(ROBOTS), `robots.txt içinde iç not izi var: ${desen}`);
  }
});

test('⚠️ robots.txt`in yönergeleri KORUNDU (temizlik yanlışlıkla kural silmesin)', () => {
  /* Yorum ayıklarken bir `Disallow` düşerse panel yüzeyi tarayıcılara açılır.
     Bu test sayıyı değil, kritik yolların VARLIĞINI kolluyor. */
  for (const yol of ['/api/', '/mcp', '/app.js', '/app.html', '/dashboard', '/admin', '/billing', '/profil']) {
    assert.ok(ROBOTS.includes(`Disallow: ${yol}`), `kritik engel kaybolmuş: ${yol}`);
  }
  for (const yol of ['/sss', '/geo', '/seo', '/danismanlik', '/llms.txt', '/sitemap.xml']) {
    assert.ok(ROBOTS.includes(`Allow: ${yol}`), `izin kaybolmuş: ${yol}`);
  }
  assert.match(ROBOTS, /^Sitemap: https:\/\/www\.okamihub\.com\/sitemap\.xml$/m, 'sitemap satırı düşmüş');
});

test('⚠️⚠️ llms.txt`teki plan kapsamları KATALOGLA uyuşuyor', () => {
  /* Sayılar elle yazılıyor (llms.txt düz metin), o yüzden ayrışması kolay ve
     sessiz. Nöbetçi her paket için katalogtaki gerçek rakamın metinde geçtiğini
     doğruluyor. */
  for (const p of Object.values(BILLING_PACKAGES)) {
    const l = getPaketLimitleri(p.plan, p.id);
    const satir = LLMS.split('\n').find((x) => x.includes(`**${p.name}**`));
    assert.ok(satir, `llms.txt icinde ${p.name} satiri yok`);
    assert.ok(satir.includes(`${l.competitorsPerSite} rakip`),
      `${p.name}: katalog ${l.competitorsPerSite} rakip diyor, llms.txt farklı → "${satir.trim()}"`);
    assert.ok(satir.includes(`${l.manualScans} manuel tarama`),
      `${p.name}: katalog ${l.manualScans} tarama diyor, llms.txt farklı`);
  }
  const f = getPlanLimits('FREE');
  const deneme = LLMS.split('\n').find((x) => x.includes('**Deneme**'));
  assert.ok(deneme && deneme.includes(`${f.competitorsPerSite} rakip`), 'Deneme satırı FREE rakip hakkıyla uyuşmuyor');
});

test('⚠️⚠️ llms.txt ABARTILI kapsam iddiası taşımıyor', () => {
  /* "tüm rakipler" ve "çok siteli" tam olarak buradaki iki yanlış iddiaydı.
     Katalogda üç paketin de site hakkı AYNI (3); "çok siteli" ayırt edici bir
     şey söylemiyor, üstelik yanlış. */
  for (const abarti of ['tüm rakipler', 'sınırsız', 'çok siteli']) {
    assert.ok(!LLMS.toLocaleLowerCase('tr').includes(abarti.toLocaleLowerCase('tr')),
      `llms.txt doğrulanamayan kapsam iddiası taşıyor: "${abarti}"`);
  }
  const siteler = new Set(Object.values(BILLING_PACKAGES).map((p) => getPaketLimitleri(p.plan, p.id).sites));
  assert.equal(siteler.size, 1, 'paketlerin site hakkı ayrıştı: "çok siteli" yasağı gözden geçirilmeli');
});
