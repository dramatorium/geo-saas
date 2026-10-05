/**
 * MOBİL PANEL · BAŞLIK AVATARI + ALT ÇUBUK.
 *
 * ⚠️⚠️ NEDEN VAR (2026-10-05, kullanıcı bildirimi: "bu kısım değişmeli" /
 *    "burası da tasarımsal olarak kötü"). İki ekran görüntüsü geldi: alt
 *    çubuk ve telefon başlığındaki avatar bloğu. Üç GERÇEK kusur çıktı,
 *    üçü de burada kilitli.
 *
 *  1) `#mbAvatar` HİÇBİR YERDE YAZILMIYORDU. Markup'taki "?" kalıcıydı;
 *     masaüstü çipi doğru çalıştığı için kusur sessizdi.
 *  2) Rozet 36px'lik dairenin İÇİNE düşüyordu ve baş harfleri yiyordu.
 *  3) Alt çubuk iki kenara YAPIŞIKTI (ölçüldü: ilk öğe x=0, son öğe x=402)
 *     ve "Daha fazla" etiketi 375px'te kırpılıyordu.
 *
 * ⚠️ Bu dosya ÖLÇÜMÜ değil, ölçümün dayandığı KURALLARI koruyor. Ölçüm
 *    iPhone 17 simülatöründe yapıldı (Playwright WebKit bu depoda dört kez
 *    yanılttı); sonuç: 320/375/390/402/430'da beş yuva, taşma yok,
 *    `sonSağ = genişlik - 10`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CSS = readFileSync(path.join(KOK, 'public/app.html'), 'utf8');
const GB = readFileSync(path.join(KOK, 'panel/05-genel-bakis.js'), 'utf8');
const VERI_HAM = readFileSync(path.join(KOK, 'panel/06-veri.js'), 'utf8');
/* ⚠️⚠️ YORUMLAR ÇIKARILIYOR. İlk yazımda iddia ham metne bakıyordu ve
   `avatarYaz(byId('mbAvatar'));` satırının BAŞINA `//` koyunca test yine
   yeşil yanıyordu: yani asıl kusuru (çağrının olmaması) yakalamıyordu.
   Mutasyonla görüldü, sonra düzeltildi. `//` yalnızca iki nokta
   gelmiyorsa yorum sayılıyor, yoksa `http://` de kesilirdi. */
const VERI = VERI_HAM.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

const BAS = CSS.indexOf('MOBİL · BAŞLIK AVATARI VE ALT ÇUBUK DÜZELTMELERİ');
const BLOK = BAS === -1 ? '' : CSS.slice(BAS);

test('⚠️⚠️ DÜZELTME BLOĞU EN SONDA (temel kurallar onu ezmesin)', () => {
  assert.notEqual(BAS, -1, 'düzeltme bloğu yok');
  /* Rozetin ve çubuk öğelerinin temel kuralları dosyanın çok yukarısında ve
     AYNI özgüllükte. Blok yukarı taşınırsa hiçbir şey hata vermez, yalnızca
     eski değerler geri gelir; bu depoda aynı sıra tuzağı sekiz kez çıktı. */
  const once = CSS.slice(0, BAS);
  for (const temel of ['.okp .mbas .mb-rozet{', '.okp .tabbar a{']) {
    const yer = once.lastIndexOf(temel);
    assert.notEqual(yer, -1, 'temel kural bulunamadı: ' + temel);
    assert.ok(BAS > yer, 'düzeltme bloğu `' + temel + '` kuralından ÖNCE: sessizce eziliyor');
  }
});

test('⚠️ MASAÜSTÜ DEĞİŞMİYOR: bütün kurallar telefon kapısının içinde', () => {
  const medya = BLOK.indexOf('@media (max-width:672px){');
  assert.notEqual(medya, -1, 'düzeltmeler telefon bloğuna alınmamış');
  const once = BLOK.slice(0, medya).replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/\.okp[^\n]*\{/.test(once), 'telefon kapısının ÖNÜNDE kural var: masaüstü de değişir');
});

/* ───────────────────────── 1) AVATAR DOLDURULUYOR ───────────────────────── */

test('⚠️⚠️ `#mbAvatar` MARKUP\'TA BOŞ BAŞLIYOR, "?" DEĞİL', () => {
  const m = GB.match(/<span class="av" id="mbAvatar"\s*>([\s\S]*?)<\/span>/);
  assert.ok(m, '`#mbAvatar` markup\'ta bulunamadı');
  assert.equal(m[1], '', 'avatara markup\'tan içerik yazılmış: baş harfler gelene kadar o görünür');
});

test('⚠️⚠️ `#mbAvatar` GERÇEKTEN YAZILIYOR (asıl kusur buydu)', () => {
  /* Kural kaynağa bakıyor çünkü kusur tam olarak "hiçbir yer yazmıyor"du:
     CSS ya da markup kontrolü bunu ASLA yakalayamazdı. */
  assert.match(VERI, /avatarYaz\(byId\('mbAvatar'\)\)/,
    '`#mbAvatar` bağlayıcıdan yazılmıyor: telefonda kalıcı yer tutucu kalır');
});

test('⚠️ İKİ AVATAR TEK YAZICIDAN BESLENİYOR', () => {
  /* Ayrı ayrı yazılsaydı biri (telefondaki) güncellenmeyi unuturdu; kusur
     zaten böyle doğdu. */
  assert.match(VERI, /const avatarYaz = function\(el\)/, '`avatarYaz` yardımcısı yok');
  assert.match(VERI, /avatarYaz\(root\.querySelector\('#profileBtn \.av'\)\)/,
    'masaüstü çipi yardımcıdan beslenmiyor: iki yüzey ayrışır');
  assert.ok(!/personInitials\([^)]*\)\s*\|\|\s*'\?'/.test(VERI),
    '"?" yer tutucusu geri gelmiş: marka renkli dairede arıza gibi okunuyor');
});

test('⚠️ BOŞ AVATARIN SİLUETİ MASKE İLE ÇİZİLİYOR, GRADYANLA DEĞİL', () => {
  /* İlk deneme kişiyi `radial-gradient` + `box-shadow` ile çizmeye
     çalışıyordu; simülatörde baş ile omuz HİZASIZ çıktı, kişi değil leke
     gibi okundu. Maskelenen SVG'nin biçimi tarayıcıya bırakılmıyor. */
  assert.match(BLOK, /\.okp \.mbas \.mb-av \.av:empty::after\{/, 'boş avatar yer tutucusu yok');
  assert.match(BLOK, /-webkit-mask:var\(--mb-kisi\)/, 'Safari için `-webkit-mask` yok: siluet hiç çizilmez');
  assert.match(BLOK, /\bmask:var\(--mb-kisi\)/, 'öneksiz `mask` yok');
  assert.match(BLOK, /--mb-kisi:url\("data:image\/svg\+xml,/, 'siluet SVG\'si tanımlı değil');
  assert.ok(!/\.av:empty::after\{[^}]*radial-gradient/.test(BLOK),
    'siluet yine gradyanla çiziliyor: hizasız çıkıyor');
});

/* ─────────────────────────── 2) ROZET KENARDA ─────────────────────────── */

test('⚠️⚠️ ROZET DAİRENİN KENARINDA, BAŞ HARFLERİN ÜSTÜNDE DEĞİL', () => {
  const kural = BLOK.match(/\.okp \.mbas \.mb-rozet\{([^}]*)\}/);
  assert.ok(kural, 'rozet düzeltmesi yok');
  const g = kural[1];
  const yuk = Number((g.match(/height:(\d+(?:\.\d+)?)px/) || [])[1]);
  assert.ok(yuk > 0 && yuk <= 15, 'rozet 15px\'ten büyük: 36px\'lik dairenin çeyreğini kaplıyor (ölçüldü: 17px\'te baş harfleri yiyordu)');
  /* Negatif konum ŞART: pozitif/sıfır değerde baloncuk tamamen dairenin
     içine düşer, ki kusurun kendisi buydu. */
  assert.match(g, /top:-\d/, 'rozet yukarı taşınmamış');
  assert.match(g, /right:-\d/, 'rozet sağa taşınmamış');
  /* Halka iki daireyi ayırıyor; kalkarsa tek lekeye dönüyorlar. */
  assert.match(g, /box-shadow:0 0 0 2px/, 'ayırıcı halka düşmüş');
});

/* ───────────────────────── 3) ALT ÇUBUK KIRPMIYOR ───────────────────────── */

test('⚠️⚠️ ÇUBUK KURALLARI `(pointer:coarse)` KAPISINDA', () => {
  /* Çubuk yalnız telefon + dokunmatikte çiziliyor. Genişliğe bakan kapıya
     `.okp .tabbar` yazılırsa fareyle kullanılan dar pencere de çubuğu
     ilgilendiren kural toplar; depodaki nöbetçi (`panel-mobil-uyum`) tam
     bunu kırmızı yaktı ve kurallar buraya taşındı. */
  const genislik = BLOK.slice(0, BLOK.indexOf('@media (max-width:672px) and (pointer:coarse){'));
  assert.ok(BLOK.includes('@media (max-width:672px) and (pointer:coarse){'),
    'çubuk düzeltmeleri dokunmatik kapısına alınmamış');
  assert.ok(!/\.okp \.tabbar/.test(genislik.replace(/\/\*[\s\S]*?\*\//g, '')),
    'çubuk kuralı yalnız genişliğe bakan kapıda: fareyle dar pencerede de uygulanır');
});

test('⚠️⚠️ ALT ÇUBUK KENARLARA YAPIŞMIYOR, YUVALAR EŞİT', () => {
  assert.match(BLOK, /\.okp \.tabbar\{[^}]*padding-inline:\d+px/,
    'çubuğun yan payı yok: ilk ve son öğe ekran kenarına yapışıyor (ölçüldü)');
  const esnek = BLOK.match(/\.okp \.tabbar a,\s*\n\s*\.okp \.tb-daha\{([^}]*)\}/);
  assert.ok(esnek, 'çubuk öğeleri için eşit yuva kuralı yok');
  assert.match(esnek[1], /flex:1 1 0/, 'sabit genişlik geri gelmiş: dar telefonda etiket kırpılır');
  assert.match(esnek[1], /min-width:0/,
    '`min-width:0` düşmüş: `1fr`/`flex` öğesi min-content altına inemez, etiket yine taşar (bu tuzak üç kez çıktı)');
});

test('⚠️ ÖLÜ KURAL GERİ GELMESİN: `tb-ikincil` ve `.fab` için flex yazılmıyor', () => {
  /* İkisi de hiçbir şey değiştirmiyor: ikincil bölümler `display:none`,
     `.okp .fab` kendi `flex:none`unu taşıyor. Ölü kural bu depoda beş kez
     yanlış güven verdi. */
  assert.ok(!/\.okp \.tabbar a\.tb-ikincil\{[^}]*flex:/.test(BLOK),
    'gizli öğeye flex yazılmış: ölü kural');
  assert.ok(!/\.okp \.tabbar \.fab\{[^}]*flex:/.test(BLOK),
    '`.fab` zaten `flex:none` taşıyor: ölü kural');
  assert.match(CSS, /\.okp \.fab\{[^}]*flex:none/, '`.okp .fab` artık `flex:none` taşımıyor: üstteki iddia dayanağını kaybetti');
  assert.match(CSS, /\.okp \.tabbar a\.tb-ikincil\{ display:none/, 'ikincil bölümler artık gizli değil: üstteki iddia dayanağını kaybetti');
});

test('⚠️ "DİĞER" ETİKETİ: "Daha fazla" yuvayı tamamen dolduruyordu', () => {
  const dugme = GB.slice(GB.indexOf('class="tb-daha"'), GB.indexOf('</button>', GB.indexOf('class="tb-daha"')));
  assert.ok(dugme, '`tb-daha` düğmesi bulunamadı');
  assert.match(dugme, /<span>Diğer<\/span>/, 'etiket kısaltılmamış: 375px\'te kırpılıyor');
});
