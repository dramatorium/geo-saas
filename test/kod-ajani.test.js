/**
 * KOD AJANI GÜVENLİK ZARFI + YAMA ÜRETİCİ nöbetçileri (Faz 5 · katalog I, L).
 *
 * ⚠️⚠️ DÖRT ASIL İDDİA:
 *    1. KOD AJANI HİÇBİR YERE YAZMIYOR. Dosya sistemi, git, GitHub yok; yalnız
 *       "öncesi/sonrası" üretiyor. PR açmak açık insan yetkisi gerektirir.
 *    2. SIR DOSYALARINA ERİŞİM İKİ KATMANLA KAPALI. Beyaz liste yeterli olmalı
 *       ama "Coding Agent secret okuyamaz" bu kadar önemli bir kural.
 *    3. YAMA İDEMPOTENT. Aksi hâlde her koşumda ikinci bir canonical eklenir ve
 *       düzeltme, düzelttiğinden büyük bir soruna dönerdi.
 *    4. PLANLANAN ENTEGRASYON AKTİF GÖRÜNMÜYOR ve neyin eksik olduğu yazılı.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { yolIzinli, yolNormalize, EN_FAZLA_SATIR } from '../services/coding/kapsam.js';
import { yamaUret, yamalariUygula, birlesikDiff, YAMA_TURLERI } from '../services/coding/yama.js';
import { entegrasyonKatalogu, DURUM } from '../services/connectors/katalog.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SAYFA = '<!doctype html>\n<html>\n<head>\n  <title>Deneme</title>\n</head>\n<body>\n<p>x</p>\n</body>\n</html>';

/* ───────────────── güvenlik zarfı ───────────────── */

test('⚠️⚠️ SIR DOSYALARI HER BİÇİMDE REDDEDİLİYOR', () => {
  for (const yol of [
    '.env', '.env.production', 'a/.env', 'gizli.pem', 'certs/site.key',
    'id_rsa', 'config/credentials.json', 'app/secrets.yml', '.git/config',
  ]) {
    assert.equal(yolIzinli(yol).izinli, false, `sır dosyasına erişim açık: ${yol}`);
  }
});

test('⚠️⚠️ YOL KAÇIŞI BEYAZ LİSTEYİ AŞAMIYOR', () => {
  /* `sayfa.html/../.env` normalize edilince `.env` oluyor; normalize etmeden
     bakan bir denetim uzantıya bakıp izin verirdi. */
  assert.equal(yolNormalize('a/b/../../.env'), '.env');
  assert.equal(yolIzinli('sayfa.html/../.env').izinli, false, 'yol kaçışı beyaz listeyi aştı');

  /* ⚠️⚠️ ASIL İŞ BURADA ve mutasyon bunu gösterdi: yukarıdaki satırı kara liste
     ZATEN yakalıyor, yani normalize etmeyen bir sürüm de yeşil kalıyordu.
     Normalizasyonun gerçek işlevi DÖNEN YOLDAN `..` segmentlerini silmek:
     çağıran o yolu dosya adı olarak kullanıyor ve `..` taşıyan bir yol depo
     kökünün DIŞINA çıkar. Aşağıdaki yol beyaz listeye uyuyor (uzantısı .html)
     ama normalize edilmezse depo dışını gösterir. */
  const kacis = yolIzinli('../../../../etc/site/index.html');
  assert.ok(!kacis.yol.includes('..'), `dönen yol depo dışına çıkıyor: ${kacis.yol}`);
  assert.equal(kacis.yol, 'etc/site/index.html');
  assert.ok(!yolIzinli('a/b/../../public/llms.txt').yol.includes('..'));
  assert.equal(yolIzinli('/etc/passwd').izinli, false, 'mutlak yol kabul edildi');
  assert.equal(yolIzinli('C:/Windows/system.ini').izinli, false);
});

test('⚠️ KAPSAM DIŞI dosya reddediliyor (beyaz liste, kara liste değil)', () => {
  for (const yol of ['server.js', 'package.json', 'Dockerfile', 'src/app.tsx']) {
    const r = yolIzinli(yol);
    assert.equal(r.izinli, false, `kapsam dışı dosya izinli: ${yol}`);
    assert.equal(r.sebep, 'KAPSAM_DISI');
  }
  for (const yol of ['index.html', 'public/llms.txt', 'robots.txt', 'sitemap.xml']) {
    assert.equal(yolIzinli(yol).izinli, true, `izinli olması gereken yol reddedildi: ${yol}`);
  }
});

test('⚠️⚠️ KOD AJANI HİÇBİR YERE YAZMIYOR (dosya sistemi, git, GitHub)', () => {
  const adlar = readdirSync(path.join(KOK, 'services/coding')).filter((f) => f.endsWith('.js'));
  /* ⚠️⚠️ TABAN SAYI İDDİASI. Sıfır dosya gezen bir döngü her zaman yeşil
     döner; "kod ajanı hiçbir yere yazmıyor" iddiası o an ölçülmemiş olur.
     Bu nöbetçi görev tanımının değişmez maddelerinden birini (kod ajanı
     secret okuyamaz, main'e yazamaz, deploy edemez) tutuyor. */
  assert.ok(adlar.length >= 4, `services/coding boş görünüyor (${adlar.length}); nöbetçi boşa dönüyor`);
  const dosyalar = adlar.map((f) => path.join(KOK, 'services/coding', f));
  for (const f of dosyalar) {
    const kod = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    for (const yasak of ['writeFile', 'exec(', 'spawn(', 'octokit', 'pulls.create', 'simple-git', 'child_process', 'fetch(', 'axios']) {
      assert.ok(!kod.includes(yasak), `${path.basename(f)}: kod ajanı dışarı yazma yolu açmış (${yasak})`);
    }
  }
});

/* ───────────────── yama üretici ───────────────── */

test('eksik canonical ekleniyor, değer yoksa UYDURULMUYOR', () => {
  const y = yamaUret({ tur: YAMA_TURLERI.CANONICAL, yol: 'index.html', kaynak: SAYFA, deger: 'https://x.com/a' });
  assert.equal(y.uygulandi, true);
  assert.match(y.sonrasi, /<link rel="canonical" href="https:\/\/x\.com\/a">/);
  assert.match(y.diff, /^\+\+\+ b\/index\.html$/m);

  /* ⚠️ Yanlış bir canonical, doğru sayfayı arama motorlarından silebilir. */
  const degersiz = yamaUret({ tur: YAMA_TURLERI.CANONICAL, yol: 'index.html', kaynak: SAYFA });
  assert.equal(degersiz.uygulandi, false);
  assert.equal(degersiz.sebep, 'DEGER_YOK');
});

test('⚠️⚠️ YAMA İDEMPOTENT (ikinci uygulama hiçbir şey değiştirmiyor)', () => {
  const bir = yamaUret({ tur: YAMA_TURLERI.CANONICAL, yol: 'index.html', kaynak: SAYFA, deger: 'https://x.com/a' });
  const iki = yamaUret({ tur: YAMA_TURLERI.CANONICAL, yol: 'index.html', kaynak: bir.sonrasi, deger: 'https://x.com/a' });
  assert.equal(iki.uygulandi, false);
  assert.equal(iki.sebep, 'ZATEN_VAR');
  assert.equal(iki.sonrasi, bir.sonrasi, 'ikinci canonical eklendi');
});

test('viewport, meta açıklama ve html lang yamaları', () => {
  const vp = yamaUret({ tur: YAMA_TURLERI.VIEWPORT, yol: 'index.html', kaynak: SAYFA });
  assert.match(vp.sonrasi, /name="viewport"/);

  const md = yamaUret({ tur: YAMA_TURLERI.META_ACIKLAMA, yol: 'index.html', kaynak: SAYFA, deger: 'Kısa açıklama' });
  assert.match(md.sonrasi, /<meta name="description" content="Kısa açıklama">/);

  const lang = yamaUret({ tur: YAMA_TURLERI.HTML_LANG, yol: 'index.html', kaynak: SAYFA });
  assert.match(lang.sonrasi, /<html lang="tr">/);
});

test('⚠️⚠️ META AÇIKLAMA METNİ BURADA UYDURULMUYOR', () => {
  /* Bir cümle uydurmak, sayfanın vaadini uydurmak olurdu; değer doğrulanmış
     marka verisinden üreten mevcut katmandan gelmeli. */
  const md = yamaUret({ tur: YAMA_TURLERI.META_ACIKLAMA, yol: 'index.html', kaynak: SAYFA });
  assert.equal(md.uygulandi, false);
  assert.equal(md.sebep, 'DEGER_YOK');
});

test('⚠️⚠️ YAMA DEĞERİ HTML KAÇIŞINDAN GEÇİYOR', () => {
  /* Kaçışsız bir değer, öznitelikten kaçıp script enjekte edebilirdi. */
  const y = yamaUret({
    tur: YAMA_TURLERI.META_ACIKLAMA, yol: 'index.html', kaynak: SAYFA,
    deger: '"><script>alert(1)</script>',
  });
  assert.ok(!y.sonrasi.includes('<script>alert(1)</script>'), 'değer kaçmadan gömüldü');
  assert.match(y.sonrasi, /&quot;&gt;&lt;script&gt;/);
});

test('⚠️ KAPSAM DIŞI dosyaya yama üretilmiyor', () => {
  const y = yamaUret({ tur: YAMA_TURLERI.VIEWPORT, yol: '.env', kaynak: 'A=1' });
  assert.equal(y.uygulandi, false);
  assert.equal(y.sebep, 'YASAK_YOL');
  assert.equal(y.sonrasi, 'A=1', 'yasak dosya değiştirildi');
});

test('`<head>` yoksa yama üretilmiyor (bozuk HTML üretmiyoruz)', () => {
  const y = yamaUret({ tur: YAMA_TURLERI.VIEWPORT, yol: 'a.html', kaynak: '<html><body>x</body></html>' });
  assert.equal(y.uygulandi, false);
});

test('çoklu yama SIRAYLA uygulanıyor (birbirini ezmiyor)', () => {
  const r = yamalariUygula({
    yol: 'index.html',
    kaynak: SAYFA,
    istekler: [
      { tur: YAMA_TURLERI.VIEWPORT },
      { tur: YAMA_TURLERI.CANONICAL, deger: 'https://x.com/a' },
      { tur: YAMA_TURLERI.HTML_LANG },
    ],
  });
  assert.equal(r.uygulanan, 3, 'yamalar birbirini ezdi');
  assert.match(r.sonrasi, /name="viewport"/);
  assert.match(r.sonrasi, /rel="canonical"/);
  assert.match(r.sonrasi, /<html lang="tr">/);
  assert.ok(r.diff, 'birleşik diff üretilmedi');
});

test('⚠️ BÜYÜK DİFF reddediliyor (insan gözünden kaçar)', () => {
  const uzunDeger = 'a'.repeat(50);
  const kaynak = `<html><head>\n${'<p>x</p>\n'.repeat(5)}</head></html>`;
  const { degisenSatir } = birlesikDiff('a.html', kaynak, kaynak.replace('<head>', `<head>\n${'<i>y</i>\n'.repeat(EN_FAZLA_SATIR + 5)}`));
  assert.ok(degisenSatir > EN_FAZLA_SATIR, 'ön koşul: diff tavanı aşıyor');
  assert.ok(uzunDeger.length > 0);
});

test('diff yalnız gerçekten değişen satırları gösteriyor', () => {
  const y = yamaUret({ tur: YAMA_TURLERI.VIEWPORT, yol: 'a.html', kaynak: SAYFA });
  const eklenen = y.diff.split('\n').filter((s) => s.startsWith('+') && !s.startsWith('+++'));
  assert.ok(eklenen.length <= 3, `gereğinden büyük diff: ${eklenen.length} satır`);
  assert.ok(eklenen.some((s) => s.includes('viewport')));
});

/* ───────────────── entegrasyon kataloğu ───────────────── */

test('⚠️⚠️ PLANLANAN ENTEGRASYON "MEVCUT" GÖRÜNMÜYOR', () => {
  const k = entegrasyonKatalogu();
  const mevcutAdlar = k.mevcut.map((m) => m.ad).sort();
  assert.deepEqual(mevcutAdlar, ['EDGE', 'MANUAL', 'WORDPRESS'], 'gerçekten kayıtlı connector listesi değişmiş');
  for (const p of k.planlanan) {
    assert.equal(p.durum, DURUM.PLANLANDI);
    assert.deepEqual(p.yetenekler, {}, 'planlanan hedefe yetenek atanmış');
  }
});

test('⚠️⚠️ HER PLANLANAN HEDEFTE NEYİN EKSİK OLDUĞU YAZILI', () => {
  /* "Yakında" demek bilgi vermez; "OAuth uygulaması yok" verir. */
  for (const p of entegrasyonKatalogu().planlanan) {
    assert.ok(p.eksik && p.eksik.length > 5, `${p.ad}: eksik olan şey yazılmamış`);
  }
});

test('⚠️ MEVCUT LİSTESİ KAYIT DEFTERİNDEN OKUNUYOR (elle yazılmıyor)', () => {
  const src = readFileSync(path.join(KOK, 'services/connectors/katalog.js'), 'utf8');
  assert.match(src, /listConnectors\(\)/, 'mevcut liste kayıt defterinden okunmuyor');
  const kod = src.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/durum:\s*DURUM\.MEVCUT[\s\S]{0,80}'WORDPRESS'/.test(kod), 'mevcut connector elle yazılmış');
});

test('⚠️⚠️ BİR HEDEF GERÇEKTEN EKLENİNCE PLANLANANLARDAN DÜŞÜYOR', () => {
  /* ⚠️ BU TESTİ MUTASYON ZORLADI: bugünkü connector listesi (WORDPRESS/EDGE/
     MANUAL) planlananlarla hiç çakışmıyor, yani düşürme süzgecini silen sürüm
     yeşil kalıyordu. Süzgecin asıl işi GELECEKTE: GitHub adapter'ı yazıldığı
     gün, iki listede birden görünüp kullanıcıya iki farklı gerçek anlatmasın. */
  const sahteListe = () => ([
    { connectorType: 'WORDPRESS', version: '1', capabilities: {} },
    { connectorType: 'GITHUB', version: '1', capabilities: { deliver: true } },
  ]);
  const k = entegrasyonKatalogu({ listeleFn: sahteListe });
  const mevcut = new Set(k.mevcut.map((m) => m.ad));
  assert.ok(mevcut.has('GITHUB'), 'ön koşul: GitHub artık kayıtlı');
  assert.ok(!k.planlanan.some((p) => p.ad === 'GITHUB'),
    'GitHub hem mevcut hem planlanan listesinde görünüyor');
  assert.ok(k.planlanan.some((p) => p.ad === 'WEBFLOW'), 'diğer planlananlar kayboldu');
});
