/**
 * MÜŞTERİYE GÖRÜNEN METİNDE JARGON YOK (7'den 70'e dil).
 *
 * ⚠️⚠️ NEDEN VAR (09-01, kullanıcı kararı): "genel web sitedeki ve paneldeki
 *    tüm teknik kelimeleri herkesin anlayacağı tarzda basitleştirmek
 *    istiyorum". Ölçüldü: panelde müşteriye görünen 17 farklı teknik kelime,
 *    57 geçiş vardı (boost 9, edge 7, injector 5, tenant 5...). Üç geçişte
 *    çevrildi; landing'de rehber/fiyat tablosundaki kaçaklar kapatıldı.
 *
 * ⚠️⚠️ BİLİNÇLİ İSTİSNALAR (çeviri DEĞİL, tanım):
 *    · "API Adresi" / "Tenant ID" / "Edge Anahtarı": müşterinin KURULU
 *      WordPress eklentisindeki alan adları (wp-plugin/...php:1365-1373
 *      ölçüldü). Panel talimatı bu adlara birebir atıf yapmak zorunda, yoksa
 *      müşteri alanları eşleştiremez.
 *    · llms.txt, JSON-LD, schema.org, WordPress, Cloudflare (Worker), SerpApi:
 *      dış standart/ürün adları; rehber sözlüğü bunları AÇIKLIYOR.
 *    · "Pazar Payı (SoV)" sözlük girdisi: kısaltma tam da açıklandığı yerde.
 *    · GEO/SEO/AI kısa etiketlerde kalır (kategori adı, SSS açıklıyor);
 *      cümle içinde "yapay zekâ" tercih edildi.
 *
 * ⚠️ TARAMA YALNIZ GÖRÜNÜR BAĞLAMLARDA: kod kimlikleri (boostRuns, data-sub,
 *    API yolları) serbesttir; yasak yalnız kullanıcının OKUDUĞU metne bakar.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Yorumları atar (JS + HTML + JSX yorumları). */
function yorumsuz(m) {
  return m
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

/** Panelden müşterinin OKUDUĞU metin parçalarını çıkarır. */
function panelGorunur(kod) {
  const parcalar = [];
  /* ⚠️ `>x<` yakalaması şablon içindeki KOD eklerini de alıyor
     (`'+esc(n.tenant)+'` gibi); onlar metin değil, değer. Kod eki kalıbı
     (`'+ ... +'`) maskeleniyor; ilk yazımda maskelenmiyordu ve iki kod
     ifadesi sahte kaçak olarak işaretlendi. */
  const kodsuz = kod.replace(/'\s*\+[\s\S]{0,160}?\+\s*'/g, '§');
  for (const m of kodsuz.matchAll(/>([^<>{}`]{3,200})</g)) {
    /* ⚠️ İki şablonun ARASINDAKİ kod da `>...<` aralığına düşebiliyor
       (ölçüldü: `</div>';  const x = f('injector') === false;  html = '<div`).
       Kod izi taşıyan çok satırlı parça metin değil. */
    if (/\n/.test(m[1]) && /(;|===|\bconst |\breturn |\n\s*\?)/.test(m[1])) continue;
    parcalar.push(m[1]);
  }
  for (const m of kod.matchAll(/(?:placeholder|title|aria-label)="([^"]{3,200})"/g)) parcalar.push(m[1]);
  /* ⚠️ `emptyVis(` LİSTEDE, VE SEBEBİ ÖLÇÜLDÜ: boş-durum metinleri bu
     yardımcıyla basılıyor ve ilk yazımda taranmıyordu; iki jargon kaçağı
     ("Injector (WP/Cloudflare)...", "Boost üretimi olan bir pakete...")
     CANLI bundle'da yakalandı, testte değil. Mesaj taşıyan yeni bir yardımcı
     eklenirse buraya da eklenmeli. */
  for (const m of kod.matchAll(/(?:toast|confirm|emptyVis)\(\s*'((?:[^'\\]|\\.){3,300})'/g)) parcalar.push(m[1]);
  return parcalar;
}

/** İstisna kalıpları maskeler: alan adları ve sözlük kısaltması. */
function istisnalariMaskele(metin) {
  return metin
    .replace(/Tenant ID/g, '§')
    .replace(/\(SoV\)/g, '§')
    .replace(/[Ee]dge [Aa]nahtar\w*/g, '§')
    .replace(/edge anahtarı/gi, '§');
}

const PANEL_YASAK = [
  /\binjector\b/i, /\bboost\b/i, /\bverdict\b/i, /\blift\b/i, /\bdeploy\b/i,
  /\bprompt\b/i, /\bworkspace\b/i, /\bSERP\b/, /\brevision\b/i,
  /\benjeksiyon\b/i, /\btenant\b/i, /\bSoV\b/, /atıf/i,
];

test('⚠️⚠️ PANEL görünür metninde jargon geri gelmemiş', () => {
  const dosyalar = readdirSync(path.join(KOK, 'panel')).filter((f) => f.endsWith('.js'));
  const kacaklar = [];
  let taranan = 0;
  for (const ad of dosyalar) {
    const kod = yorumsuz(readFileSync(path.join(KOK, 'panel', ad), 'utf8'));
    for (const parca of panelGorunur(kod)) {
      taranan += 1;
      const m = istisnalariMaskele(parca);
      for (const re of PANEL_YASAK) {
        if (re.test(m)) kacaklar.push(`${ad}: [${re}] "${parca.trim().slice(0, 80)}"`);
      }
    }
  }
  assert.ok(taranan >= 400, `beklenenden az görünür parça tarandı (${taranan}); çıkarım deseni bozulmuş olabilir`);
  assert.deepEqual(
    [...new Set(kacaklar)],
    [],
    'Müşteriye görünen metne jargon sızmış:\n  ' + [...new Set(kacaklar)].join('\n  ') + '\n\n'
    + 'Kullanıcı kararı (09-01): görünür metin 7\'den 70\'e herkesin anlayacağı dilde.\n'
    + 'Sözlük: boost=iyileştirme · injector=site bağlantısı · verdict=sonuç · lift=artış ·\n'
    + 'deploy=yayınlama · prompt=soru · atıf=anılma · tenant=site · workspace=hesap/ekip ·\n'
    + 'SERP=Google sıralaması · revision=sürüm. İstisnalar dosya başındaki notta.',
  );
});

const LANDING_YASAK = [
  /\binjector\b/i, /\bverdict\b/i, /\bboost\b/i, /\bdeploy\b/i, /atıf/i, /\benjeksiyon\b/i,
];

test('⚠️⚠️ LANDING görünür metninde jargon geri gelmemiş', () => {
  const kokler = [
    path.join(KOK, 'landing/src/components/sections'),
    path.join(KOK, 'landing/src/app/rehber'),
    path.join(KOK, 'landing/src/lib'),
  ];
  const kacaklar = [];
  let taranan = 0;
  for (const kok of kokler) {
    for (const ad of readdirSync(kok)) {
      if (!/\.(tsx|ts)$/.test(ad)) continue;
      const kod = yorumsuz(readFileSync(path.join(kok, ad), 'utf8'));
      /* Landing'de yasak kelimeler kod kimliğinde geçmiyor (ölçüldü); dosyanın
         yorumsuz tamamı taranabilir. Tek istisna: değişken adı olarak `boost`
         yok, `deploy` yok; varsa bu test onları da yakalar ve o zaman çıkarım
         daraltılır, yasak gevşetilmez. */
      taranan += 1;
      for (const re of LANDING_YASAK) {
        const m = kod.match(re);
        if (m) {
          const at = kod.search(re);
          kacaklar.push(`${ad}: [${re}] "…${kod.slice(Math.max(0, at - 30), at + 40).replace(/\s+/g, ' ')}…"`);
        }
      }
    }
  }
  assert.ok(taranan >= 20, `beklenenden az dosya tarandı (${taranan})`);
  assert.deepEqual(
    [...new Set(kacaklar)],
    [],
    'Landing görünür metnine jargon sızmış:\n  ' + [...new Set(kacaklar)].join('\n  '),
  );
});
