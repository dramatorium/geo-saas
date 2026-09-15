/**
 * HOŞ GELDİN MEKTUBU + ORTAK E-POSTA KABUĞU.
 *
 * ⚠️⚠️ EN ÖNEMLİ İDDİA: MEKTUP NE İKİ KEZ GİDER NE SESSİZCE KAYBOLUR. Kira
 *    (`hosgeldinSahiplenildiAt`) ile teslim (`hosgeldinGonderildiAt`) ayrı:
 *    eşzamanlı iki yol yalnız bir kez gönderir, gönderim ortasında ölen süreç
 *    kira dolunca yeniden denenir (09-16 denetimi).
 * ⚠️⚠️ İKİNCİ İDDİA: KAYITTAN BİR SAAT ÖNCE GİTMEZ. Nöbet bir saat kuralını
 *    uyguluyor, toplu betik yalnız nöbet penceresinden eski hesaplara dokunuyor.
 * ⚠️⚠️ ÜÇÜNCÜ İDDİA: SAĞLAYICIYA YÜKLENMEZ. Başarısız gönderim kira süresince
 *    bekler, en fazla `MAKS_DENEME` kez denenir; nöbet ardışık hatada durup
 *    soğur, turu süreyle sınırlı.
 * ⚠️⚠️ DÖRDÜNCÜ İDDİA: METİN KULLANICININ ŞABLONU; özel mesaj yalnız gerçek
 *    veriden, veri yoksa paragraf hiç basılmıyor.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import prisma from '../services/db/prisma.js';
import { renderHosgeldinEmail, renderAuthEmail, alanAdi, ozelMesaj } from '../services/email/templates.js';
import { paragraf } from '../services/email/kabuk.js';
import {
  hosgeldinGonder, hosgeldinSupur, hosgeldinToplu, hosgeldinTuru, adresiMaskele, sogumayiSifirla, kaliciAliciReddi,
  ARDISIK_HATA_SINIRI, GECIKME_DK, KIRA_DK, MAKS_DENEME, MEKTUP_GONDEREN_ADI, SUPURME_ARDISIK_HATA,
  SOGUMA_MS, TUR_SURESI_MS,
} from '../services/email/hosgeldin.js';
import { buildMailOptions, gonderenAdresi } from '../services/mailer.js';

const GUN = 24 * 60 * 60 * 1000;
const DK = 60 * 1000;
const SIMDI = new Date('2026-09-15T10:00:00Z');
const onceDk = (dk) => new Date(SIMDI.getTime() - dk * DK);
const sonraDk = (dk) => new Date(SIMDI.getTime() + dk * DK);
const bekleme = async () => {};

function kullanici(ek = {}) {
  return {
    id: 'u1',
    email: 'ali@ornek.com',
    name: 'Ali Veli',
    role: 'CLIENT',
    workspaceId: 'ws1',
    createdAt: onceDk(90),
    emailVerifiedAt: null,
    bannedAt: null,
    hosgeldinGonderildiAt: null,
    hosgeldinSahiplenildiAt: null,
    hosgeldinDenemeSayisi: 0,
    ...ek,
  };
}

function sahteGonder(sonuc = { delivered: true, configured: true }) {
  const cagrilar = [];
  const fn = async (posta) => {
    cagrilar.push(posta);
    return typeof sonuc === 'function' ? sonuc(posta) : sonuc;
  };
  fn.cagrilar = cagrilar;
  return fn;
}

async function satir(id) {
  return prisma.user.findUnique({ where: { id } });
}

beforeEach(() => {
  prisma.__reset();
  sogumayiSifirla();
});

/* ─────────────── tekillik, kira, teslim ─────────────── */

test('aynı kullanıcıya aynı anda üç yol gelse de mektup bir kez gider; teslim işaretlenir, kira boşalır', async () => {
  prisma.__seed('user', [kullanici()]);
  const gonder = sahteGonder();
  const sonuclar = await Promise.all([1, 2, 3].map(() => hosgeldinGonder('u1', { gonder, simdi: SIMDI })));
  assert.equal(gonder.cagrilar.length, 1, 'mektup birden fazla kez gitti');
  assert.equal(sonuclar.filter((s) => s.durum === 'gonderildi').length, 1);
  const r = await satir('u1');
  assert.ok(r.hosgeldinGonderildiAt, 'teslim işaretlenmedi');
  assert.equal(r.hosgeldinSahiplenildiAt, null, 'teslimden sonra kira asılı kaldı');
  assert.equal(r.hosgeldinDenemeSayisi, 0, 'başarılı gönderim deneme hakkı tüketti');

  const tekrar = await hosgeldinGonder('u1', { gonder, simdi: sonraDk(60) });
  assert.equal(tekrar.durum, 'atlandi');
  assert.equal(gonder.cagrilar.length, 1);
});

test('başarısız gönderim kirayı BIRAKMAZ: kira süresince beklenir, süre dolunca yeniden denenir', async () => {
  prisma.__seed('user', [kullanici()]);
  const bozuk = sahteGonder({ delivered: false, configured: true, error: 'SMTP 421' });
  const ilk = await hosgeldinGonder('u1', { gonder: bozuk, simdi: SIMDI });
  assert.equal(ilk.durum, 'basarisiz');
  let r = await satir('u1');
  assert.equal(r.hosgeldinGonderildiAt, null, 'başarısız gönderim teslim sayıldı');
  assert.ok(r.hosgeldinSahiplenildiAt, 'başarısız gönderimde kira bırakıldı; sonraki turda hemen yeniden denenir');

  const saglam = sahteGonder();
  const hemen = await hosgeldinGonder('u1', { gonder: saglam, simdi: sonraDk(5) });
  assert.equal(hemen.durum, 'atlandi', 'kira dolmadan yeniden denendi');
  assert.equal(saglam.cagrilar.length, 0);

  const sonra = await hosgeldinGonder('u1', { gonder: saglam, simdi: sonraDk(KIRA_DK + 1) });
  assert.equal(sonra.durum, 'gonderildi');
  r = await satir('u1');
  assert.ok(r.hosgeldinGonderildiAt);
  assert.equal(r.hosgeldinDenemeSayisi, 0, 'geçici SMTP hatası deneme hakkı tüketti');
});

test('fırlatan sağlayıcı da kirayı tutar; kira dolunca mektup gider', async () => {
  prisma.__seed('user', [kullanici()]);
  const firlatan = async () => { throw new Error('bağlantı koptu'); };
  const sonuc = await hosgeldinGonder('u1', { gonder: firlatan, simdi: SIMDI });
  assert.equal(sonuc.durum, 'basarisiz');
  assert.equal((await satir('u1')).hosgeldinGonderildiAt, null);

  const saglam = sahteGonder();
  assert.equal((await hosgeldinGonder('u1', { gonder: saglam, simdi: sonraDk(KIRA_DK + 1) })).durum, 'gonderildi');
});

test('gönderim ortasında ölen süreç: kirası dolmuş, teslimsiz satır nöbette yeniden aday; kirası taze olan değil', async () => {
  prisma.__seed('user', [
    kullanici({ id: 'oldu', email: 'oldu@x.co', workspaceId: 'w1', hosgeldinSahiplenildiAt: onceDk(KIRA_DK + 5), hosgeldinDenemeSayisi: 1 }),
    kullanici({ id: 'taze', email: 'taze@x.co', workspaceId: 'w2', hosgeldinSahiplenildiAt: onceDk(2), hosgeldinDenemeSayisi: 1 }),
  ]);
  const gonder = sahteGonder();
  await hosgeldinSupur({ gonder, simdi: SIMDI, bekle: bekleme });
  assert.deepEqual(gonder.cagrilar.map((p) => p.to), ['oldu@x.co'], 'ölen sürecin mektubu kayboldu ya da taze kira çiğnendi');
});

test('SMTP yoksa kira bırakılır ve deneme sayılmaz (yapılandırma eksikliği gönderim denemesi değil)', async () => {
  prisma.__seed('user', [kullanici()]);
  const smtpYok = sahteGonder({ delivered: false, configured: false });
  const sonuc = await hosgeldinGonder('u1', { gonder: smtpYok, simdi: SIMDI });
  assert.equal(sonuc.neden, 'smtp-yok');
  const r = await satir('u1');
  assert.equal(r.hosgeldinSahiplenildiAt, null);
  assert.equal(r.hosgeldinDenemeSayisi, 0);
  assert.equal(r.hosgeldinGonderildiAt, null);
});

test('deneme hakkı biten satır bir daha denenmez', async () => {
  prisma.__seed('user', [kullanici({ hosgeldinDenemeSayisi: MAKS_DENEME })]);
  const gonder = sahteGonder();
  assert.equal((await hosgeldinGonder('u1', { gonder, simdi: SIMDI })).durum, 'atlandi');
  const nobet = await hosgeldinSupur({ gonder, simdi: SIMDI, bekle: bekleme });
  assert.equal(nobet.aday, 0);
  assert.equal(gonder.cagrilar.length, 0);
});

test('teslim işaretlemesi bir kez düşerse yeniden denenir (yoksa mektup kira sonrası ikinci kez giderdi)', async () => {
  prisma.__seed('user', [kullanici()]);
  let dusurdu = false;
  const db = {
    user: {
      updateMany: (a) => prisma.user.updateMany(a),
      findUnique: (a) => prisma.user.findUnique(a),
      findFirst: (a) => prisma.user.findFirst(a),
      update: async (a) => {
        if (a.data.hosgeldinGonderildiAt && !dusurdu) { dusurdu = true; throw new Error('P1001 bağlantı koptu'); }
        return prisma.user.update(a);
      },
    },
    tenant: { findFirst: (a) => prisma.tenant.findFirst(a) },
    workspace: { findUnique: (a) => prisma.workspace.findUnique(a) },
  };
  const gonder = sahteGonder();
  const sonuc = await hosgeldinGonder('u1', { db, gonder, simdi: SIMDI });
  assert.equal(sonuc.durum, 'gonderildi');
  assert.ok(dusurdu, 'senaryo tetiklenmedi');
  assert.ok((await satir('u1')).hosgeldinGonderildiAt, 'ikinci denemede işaretlenmedi');
});

test('yasaklı hesaba gitmez', async () => {
  prisma.__seed('user', [kullanici({ bannedAt: SIMDI })]);
  const gonder = sahteGonder();
  const sonuc = await hosgeldinGonder('u1', { gonder, simdi: SIMDI });
  assert.equal(sonuc.durum, 'atlandi');
  assert.equal(gonder.cagrilar.length, 0);
});

test('mektup kurucunun adıyla gönderiliyor ama adres değişmiyor', async () => {
  prisma.__seed('user', [kullanici()]);
  const gonder = sahteGonder();
  await hosgeldinGonder('u1', { gonder, simdi: SIMDI });
  assert.equal(gonder.cagrilar[0].fromName, MEKTUP_GONDEREN_ADI);
  assert.match(MEKTUP_GONDEREN_ADI, /Kadirhan Aydın/);

  const gonderen = gonderenAdresi(MEKTUP_GONDEREN_ADI);
  assert.equal(gonderen.name, MEKTUP_GONDEREN_ADI);
  assert.ok('address' in gonderen, 'gönderen nesnesinde adres alanı yok');
});

/* ─────────────── nöbet: zamanlama ve frenler ─────────────── */

test('nöbet: kayıttan bir saat geçmeden göndermez; geçince doğrulanmamış olsa da gönderir', async () => {
  assert.equal(GECIKME_DK, 60);
  prisma.__seed('user', [
    kullanici({ id: 'otuz', email: 'otuz@x.co', workspaceId: 'w1', createdAt: onceDk(30) }),
    kullanici({ id: 'elli9', email: 'elli9@x.co', workspaceId: 'w2', createdAt: onceDk(59) }),
    kullanici({ id: 'saat', email: 'saat@x.co', workspaceId: 'w3', createdAt: onceDk(61) }),
    kullanici({ id: 'dogrulanmis', email: 'dogrulanmis@x.co', workspaceId: 'w4', createdAt: onceDk(120), emailVerifiedAt: onceDk(100) }),
  ]);
  const gonder = sahteGonder();
  const sonuc = await hosgeldinSupur({ gonder, simdi: SIMDI, bekle: bekleme });
  assert.deepEqual(gonder.cagrilar.map((p) => p.to).sort(), ['dogrulanmis@x.co', 'saat@x.co']);
  assert.equal(sonuc.gonderilen, 2);
  assert.equal((await satir('otuz')).hosgeldinSahiplenildiAt, null, 'bir saat dolmadan sahiplenildi');
});

test('nöbet eski hesaplara, yasaklıya ve mektup almışa dokunmaz', async () => {
  prisma.__seed('user', [
    kullanici({ id: 'eski', email: 'eski@x.co', workspaceId: 'w1', createdAt: new Date(SIMDI.getTime() - 30 * GUN), emailVerifiedAt: SIMDI }),
    kullanici({ id: 'dort', email: 'dort@x.co', workspaceId: 'w2', createdAt: new Date(SIMDI.getTime() - 4 * GUN) }),
    kullanici({ id: 'yasakli', email: 'yasakli@x.co', workspaceId: 'w3', bannedAt: SIMDI }),
    kullanici({ id: 'almis', email: 'almis@x.co', workspaceId: 'w4', hosgeldinGonderildiAt: onceDk(10) }),
  ]);
  const gonder = sahteGonder();
  const sonuc = await hosgeldinSupur({ gonder, simdi: SIMDI, bekle: bekleme });
  assert.equal(gonder.cagrilar.length, 0, `nöbet dokunmaması gereken hesaba gönderdi: ${gonder.cagrilar.map((p) => p.to)}`);
  assert.equal(sonuc.aday, 0);
});

test('nöbet tavanı aşmıyor', async () => {
  prisma.__seed('user', Array.from({ length: 5 }, (_, i) => (
    kullanici({ id: `k${i}`, email: `k${i}@x.co`, workspaceId: `w${i}`, createdAt: onceDk(70 + i) })
  )));
  const gonder = sahteGonder();
  const sonuc = await hosgeldinSupur({ gonder, simdi: SIMDI, tavan: 3, bekle: bekleme });
  assert.equal(sonuc.aday, 3);
  assert.equal(gonder.cagrilar.length, 3);
});

test('nöbet ardışık hatada turu keser ve soğur; soğuma bitmeden yeni tur sağlayıcıya hiç gitmez', async () => {
  prisma.__seed('user', Array.from({ length: 8 }, (_, i) => (
    kullanici({ id: `k${i}`, email: `k${i}@x.co`, workspaceId: `w${i}`, createdAt: onceDk(70 + i) })
  )));
  let t = 1_000_000;
  const saat = () => t;
  const bozuk = sahteGonder({ delivered: false, configured: true, error: '553 Sender address rejected' });

  const ilk = await hosgeldinSupur({ gonder: bozuk, simdi: SIMDI, bekle: bekleme, saat });
  assert.equal(bozuk.cagrilar.length, SUPURME_ARDISIK_HATA, 'ardışık hatada durmadı');
  assert.match(String(ilk.durduruldu), /arka arkaya/);

  t += 10 * DK;
  const soguk = await hosgeldinSupur({ gonder: bozuk, simdi: sonraDk(20), bekle: bekleme, saat });
  assert.match(String(soguk.durduruldu), /soğuma/);
  assert.equal(bozuk.cagrilar.length, SUPURME_ARDISIK_HATA, 'soğumada sağlayıcıya yine gidildi');

  t += SOGUMA_MS;
  const saglam = sahteGonder();
  const sonra = await hosgeldinSupur({ gonder: saglam, simdi: sonraDk(KIRA_DK + 30), bekle: bekleme, saat });
  assert.ok(sonra.gonderilen > 0, 'soğuma bittikten sonra gönderim başlamadı');
});

test('nöbet turu süreyle sınırlı; kalanlar sonraki tura kalır', async () => {
  prisma.__seed('user', Array.from({ length: 4 }, (_, i) => (
    kullanici({ id: `k${i}`, email: `k${i}@x.co`, workspaceId: `w${i}`, createdAt: onceDk(70 + i) })
  )));
  let cagri = 0;
  /* 1: soğuma kontrolü, 2: tur başlangıcı, 3: ilk gönderimden önce; sonrası süre dolmuş. */
  const saat = () => (cagri++ < 3 ? 0 : TUR_SURESI_MS + 1);
  const gonder = sahteGonder();
  const sonuc = await hosgeldinSupur({ gonder, simdi: SIMDI, bekle: bekleme, saat });
  assert.equal(sonuc.gonderilen, 1);
  assert.match(String(sonuc.durduruldu), /tur süresi/);
});

test('sözleşme: gönderim yalnız nöbetten; nöbet haftalık cron doğrulamasından ÖNCE kuruluyor', () => {
  for (const dosya of ['../controllers/authController.js', '../controllers/googleAuthController.js']) {
    const kaynak = readFileSync(new URL(dosya, import.meta.url), 'utf8');
    assert.ok(!/hosgeldin/i.test(kaynak), `${dosya} mektubu anında tetikliyor (bir saat kuralı bozulur)`);
  }
  const nobet = readFileSync(new URL('../services/scheduler/agentHeartbeat.js', import.meta.url), 'utf8');
  assert.match(nobet, /HOSGELDIN_CRON = '\*\/5 \* \* \* \*'/, 'nöbet beş dakikada bir değil');
  assert.match(nobet, /withLock\(HOSGELDIN_LOCK_KEY/, 'nöbet dağıtık kilit almıyor');
  assert.match(nobet, /await hosgeldinSupur\(\)/);
  assert.match(nobet, /HOSGELDIN_EPOSTASI === 'false'/, 'acil durdurma anahtarı yok');
  assert.match(
    nobet,
    /export function startScheduler\(\) \{\s*startHosgeldinNobeti\(\);\s*if \(!cron\.validate\(WEEKLY_CRON\)\)/,
    'geçersiz haftalık cron hoş geldin nöbetini de kurulmadan bırakır',
  );
});

/* ─────────────── toplu betik ─────────────── */

test('toplu gönderim varsayılanda KURU KOŞU: sayar, maskeler, hiçbir şey göndermez ve sahiplenmez', async () => {
  const eski = new Date(SIMDI.getTime() - 60 * GUN);
  prisma.__seed('user', [
    kullanici({ id: 'a', email: 'ayse@x.co', workspaceId: 'w1', createdAt: eski, emailVerifiedAt: eski }),
    kullanici({ id: 'b', email: 'bora@x.co', workspaceId: 'w2', createdAt: eski, emailVerifiedAt: eski }),
    kullanici({ id: 'c', email: 'cem@x.co', workspaceId: 'w3', createdAt: eski }),
  ]);
  const gonder = sahteGonder();
  const sonuc = await hosgeldinToplu({ gonder, simdi: SIMDI });
  assert.equal(sonuc.kip, 'kuru');
  assert.equal(sonuc.dogrulanmisBekleyen, 2);
  assert.equal(sonuc.dogrulanmamisBekleyen, 1);
  assert.equal(gonder.cagrilar.length, 0, 'kuru koşu e-posta gönderdi');
  assert.equal((await satir('a')).hosgeldinSahiplenildiAt, null);
  assert.ok(sonuc.ornek.every((adres) => adres.includes('***')), 'kuru koşu adresleri maskesiz yazdı');
});

test('toplu gönderim nöbet penceresindeki hesaplara DOKUNMAZ (bir saat kuralı delinmesin)', async () => {
  prisma.__seed('user', [
    kullanici({ id: 'bes', email: 'bes@x.co', workspaceId: 'w1', createdAt: onceDk(5), emailVerifiedAt: onceDk(3) }),
    kullanici({ id: 'iki', email: 'iki@x.co', workspaceId: 'w2', createdAt: new Date(SIMDI.getTime() - 2 * GUN), emailVerifiedAt: SIMDI }),
    kullanici({ id: 'eski', email: 'eski@x.co', workspaceId: 'w3', createdAt: new Date(SIMDI.getTime() - 10 * GUN), emailVerifiedAt: SIMDI }),
  ]);
  const gonder = sahteGonder();
  const kuru = await hosgeldinToplu({ gonder, simdi: SIMDI });
  assert.equal(kuru.dogrulanmisBekleyen, 1, 'kuru koşu penceredeki hesapları da saydı');
  const sonuc = await hosgeldinToplu({ gonder, uygula: true, bekle: bekleme, simdi: SIMDI });
  assert.deepEqual(gonder.cagrilar.map((p) => p.to), ['eski@x.co']);
  assert.equal(sonuc.gonderilen, 1);
});

test('toplu gönderim: yalnız doğrulanmışlar, tavanla sınırlı, tekrar çalıştırmak güvenli, eskilere "mevcut" metni', async () => {
  const eski = new Date(SIMDI.getTime() - 60 * GUN);
  prisma.__seed('user', [
    kullanici({ id: 'a', email: 'a@x.co', workspaceId: 'w1', createdAt: eski, emailVerifiedAt: eski }),
    kullanici({ id: 'b', email: 'b@x.co', workspaceId: 'w2', createdAt: new Date(eski.getTime() + 1000), emailVerifiedAt: eski }),
    kullanici({ id: 'c', email: 'c@x.co', workspaceId: 'w3', createdAt: new Date(eski.getTime() + 2000), emailVerifiedAt: eski }),
    kullanici({ id: 'd', email: 'd@x.co', workspaceId: 'w4', createdAt: eski }),
  ]);
  const gonder = sahteGonder();

  const tur1 = await hosgeldinToplu({ gonder, uygula: true, tavan: 2, bekle: bekleme, simdi: SIMDI });
  assert.equal(tur1.gonderilen, 2);
  assert.equal(tur1.tavanDoldu, true);

  const tur2 = await hosgeldinToplu({ gonder, uygula: true, tavan: 2, bekle: bekleme, simdi: SIMDI });
  assert.equal(tur2.gonderilen, 1);

  const tur3 = await hosgeldinToplu({ gonder, uygula: true, tavan: 2, bekle: bekleme, simdi: SIMDI });
  assert.equal(tur3.secilen, 0);

  const alicilar = gonder.cagrilar.map((p) => p.to).sort();
  assert.deepEqual(alicilar, ['a@x.co', 'b@x.co', 'c@x.co'], 'aynı kişiye iki kez ya da doğrulanmamışa gitti');
  for (const p of gonder.cagrilar) {
    assert.match(p.subject, /kısa bir not/i, 'eski kullanıcıya "hoş geldiniz" konusu gitti');
    assert.ok(!/kaydolduğunuzu|hoş geldiniz/i.test(p.text), 'eski kullanıcıya "yeni kaydoldunuz" metni gitti');
  }
});

test('toplu gönderim arka arkaya hatada durur ve kimseyi "gönderildi" işaretli bırakmaz', async () => {
  const eski = new Date(SIMDI.getTime() - 60 * GUN);
  prisma.__seed('user', Array.from({ length: ARDISIK_HATA_SINIRI + 3 }, (_, i) => (
    kullanici({ id: `k${i}`, email: `k${i}@x.co`, workspaceId: `w${i}`, createdAt: new Date(eski.getTime() + i), emailVerifiedAt: eski })
  )));
  const gonder = sahteGonder({ delivered: false, configured: true, error: 'rate limit' });
  const sonuc = await hosgeldinToplu({ gonder, uygula: true, bekle: bekleme, simdi: SIMDI });
  assert.ok(sonuc.durduruldu, 'ardışık hatada durmadı');
  assert.equal(gonder.cagrilar.length, ARDISIK_HATA_SINIRI);
  const isaretli = await prisma.user.findMany({ where: { hosgeldinGonderildiAt: { not: null } } });
  assert.equal(isaretli.length, 0);
});

/* ─────────────── metin türü ve kişisel paragraf ─────────────── */

test('metin türü: eski hesap "mevcut", ekibe sonradan katılan "davet", kendi hesabını açan "yeni"', async () => {
  assert.equal(hosgeldinTuru({ createdAt: new Date(SIMDI.getTime() - 30 * GUN), simdi: SIMDI, ekipte: false }), 'mevcut');
  assert.equal(hosgeldinTuru({ createdAt: SIMDI, simdi: SIMDI, ekipte: true }), 'davet');
  assert.equal(hosgeldinTuru({ createdAt: SIMDI, simdi: SIMDI, ekipte: false }), 'yeni');

  prisma.__seed('user', [
    kullanici({ id: 'sahip', email: 'sahip@x.co', createdAt: new Date(SIMDI.getTime() - 2 * GUN), hosgeldinGonderildiAt: SIMDI }),
    kullanici({ id: 'davetli', email: 'davetli@x.co', createdAt: onceDk(70) }),
  ]);
  const gonder = sahteGonder();
  const sonuc = await hosgeldinGonder('davetli', { gonder, simdi: SIMDI });
  assert.equal(sonuc.tur, 'davet');
  assert.match(gonder.cagrilar[0].text, /çalışma alanına katıldığınızı gördük/);
});

test('davet paragrafı: çalışma alanında site YOKSA ölçüm vaadi yok; varsa sitenin adıyla', () => {
  assert.equal(ozelMesaj({ tur: 'davet' }), 'Ekibinizin Okami çalışma alanına katıldığınızı gördük.');
  const siteli = ozelMesaj({ tur: 'davet', siteAdresi: 'https://ekip-sitesi.com' });
  assert.match(siteli, /ekip-sitesi\.com için sonuçları panelinizden takip edebilirsiniz/);
});

test('kişisel paragraf: kurulumda eklenen site kayıtta yazılandan önce gelir', async () => {
  prisma.__seed('workspace', [{ id: 'ws1', name: 'Ali', signupMeta: { website: 'https://www.kayit-sitesi.com/' } }]);
  prisma.__seed('tenant', [{ id: 't1', name: 'Site', url: 'https://www.Eklenen-Site.com/iletisim', workspaceId: 'ws1', createdAt: onceDk(80) }]);
  prisma.__seed('user', [kullanici()]);
  const gonder = sahteGonder();
  await hosgeldinGonder('u1', { gonder, simdi: SIMDI });
  const { text, html } = gonder.cagrilar[0];
  assert.match(text, /Kurulumda eklenen-site\.com adresini eklediğinizi gördük/);
  assert.ok(html.includes('eklenen-site.com'));
  assert.ok(!text.includes('kayit-sitesi.com'), 'iki kişisel cümle birden basıldı');
});

test('kişisel paragraf: site eklenmemişse kayıtta yazılan site; hiçbiri yoksa paragraf YOK', async () => {
  prisma.__seed('workspace', [
    { id: 'ws1', name: 'Ali', signupMeta: { website: 'kayit-sitesi.com.tr' } },
    { id: 'ws2', name: 'Veli', signupMeta: null },
  ]);
  prisma.__seed('user', [
    kullanici(),
    kullanici({ id: 'u2', email: 'veli@x.co', workspaceId: 'ws2' }),
  ]);
  const gonder = sahteGonder();
  await hosgeldinGonder('u1', { gonder, simdi: SIMDI });
  await hosgeldinGonder('u2', { gonder, simdi: SIMDI });

  assert.match(gonder.cagrilar[0].text, /Kayıt sırasında kayit-sitesi\.com\.tr adresini paylaşmıştınız/);

  const bos = gonder.cagrilar[1].text;
  assert.ok(!/Kurulumda|Kayıt sırasında|çalışma alanına katıldığınızı/.test(bos), 'veri yokken kişisel paragraf uyduruldu');
  assert.ok(!/[[\]]/.test(bos), 'şablonun köşeli parantezli yer tutucusu sızdı');
});

test('alan adı ayıklama: geçersiz ya da tehlikeli girdi mektuba girmez; Türkçe alan adı okunur basılır', () => {
  assert.equal(alanAdi('https://www.Ornek.com/yol?x=1'), 'ornek.com');
  assert.equal(alanAdi('ornek.com.tr'), 'ornek.com.tr');
  assert.equal(alanAdi('https://öztürkinşaat.com.tr'), 'öztürkinşaat.com.tr', 'punycode mektuba basıldı');
  assert.equal(alanAdi('https://www.öztürkinşaat.com.tr/iletisim'), 'öztürkinşaat.com.tr');
  assert.equal(alanAdi('xn--ztrkinaat-z7a2et3e.com.tr'), 'öztürkinşaat.com.tr', 'kayıtlı punycode adres okunur basılmadı');
  assert.equal(alanAdi('şirketim'), null);
  assert.equal(alanAdi('javascript:alert(1)'), null);
  assert.equal(alanAdi('ftp://ornek.com'), null);
  assert.equal(alanAdi(''), null);
  assert.equal(alanAdi(null), null);
  assert.equal(ozelMesaj({ tur: 'yeni' }), null);
  assert.equal(ozelMesaj({ tur: 'mevcut', siteAdresi: 'ornek.com' }), 'Panelinizden ornek.com için sonuçları takip edebilirsiniz.');
});

/* ─────────────── şablon sadakati ve kabuk ─────────────── */

test('mektup kullanıcının şablonunu taşıyor; bilinçli sapmalar dışında metin korunuyor', () => {
  const { subject, text, html } = renderHosgeldinEmail({ ad: 'Ayşe Yılmaz', tur: 'yeni' });
  const sablonCumleleri = [
    'Esenlikler, Ayşe Yılmaz.',
    'Ben Kadirhan Aydın, Okami’nin kurucu ortaklarından ve Okamihub web sitesinin yöneticisiyim.',
    'Öncelikle hoş geldiniz! Okami’nin hizmetleriyle ilgilendiğinizi görmekten memnuniyet duyuyoruz.',
    'Herhangi bir sorunuz olması veya hizmetlerimiz hakkında daha fazla bilgi almak istemeniz hâlinde size memnuniyetle yardımcı oluruz',
    'İhtiyaçlarınıza uygun çözümler sunmak bizim için önemlidir.',
    'Ayrıca, web sitemizdeki deneyiminizi bizimle paylaşmanızdan büyük memnuniyet duyarız.',
    'Geri bildirimleriniz, müşteri deneyimini geliştirmemiz açısından bizim için oldukça değerlidir.',
    'Saygılarımla,',
    'Kadirhan Aydın',
    'Kurucu Ortak',
  ];
  for (const cumle of sablonCumleleri) {
    assert.ok(text.includes(cumle), `düz metinde şablon cümlesi eksik: ${cumle}`);
    assert.ok(html.includes(cumle), `HTML'de şablon cümlesi eksik: ${cumle}`);
  }
  assert.ok(!/ziyaret ettiğinizi fark ettik/.test(text), 'ziyaret izlendiğini ima eden cümle geri gelmiş');
  assert.match(text, /kaydolduğunuzu gördük/);
  assert.match(text, /yanıtlamanız yeterli/);
  assert.match(subject, /hoş geldiniz/i);
  assert.ok(html.includes('Bu e-postayı Okami’de hesap açtığınız için bir kez aldınız.'), 'mektuba özgü alt bilgi yok');
});

test('eski hesap mektubu: yalnız giriş cümlesi değişiyor, şablonun ikinci cümlesi AYNEN', () => {
  const { subject, text, html } = renderHosgeldinEmail({ ad: 'Ayşe Yılmaz', tur: 'mevcut' });
  const cumleler = [
    'Esenlikler, Ayşe Yılmaz.',
    'Ben Kadirhan Aydın, Okami’nin kurucu ortaklarından ve Okamihub web sitesinin yöneticisiyim.',
    'Okami’yi tercih ettiğiniz için teşekkür ederiz.',
    'Okami’nin hizmetleriyle ilgilendiğinizi görmekten memnuniyet duyuyoruz.',
    'İhtiyaçlarınıza uygun çözümler sunmak bizim için önemlidir.',
    'Geri bildirimleriniz, müşteri deneyimini geliştirmemiz açısından bizim için oldukça değerlidir.',
    'Saygılarımla,',
    'Kurucu Ortak',
  ];
  for (const cumle of cumleler) {
    assert.ok(text.includes(cumle), `düz metinde eksik: ${cumle}`);
    assert.ok(html.includes(cumle), `HTML'de eksik: ${cumle}`);
  }
  assert.equal(subject, 'Okami’den kısa bir not');
  assert.ok(!/hoş geldiniz|kaydolduğunuzu/i.test(text + subject));
  assert.ok(html.includes('Bu e-postayı Okami hesabınız olduğu için bir kez aldınız.'));
});

test('mektup: ad yoksa selam düzgün, ad kaçışlanıyor, logo mutlak PNG (v2), uzun tire ve yasak kelime yok', () => {
  assert.ok(renderHosgeldinEmail({ ad: null }).text.startsWith('Esenlikler.\n'), 'ad yokken selam bozuk');
  assert.ok(renderHosgeldinEmail({ ad: '   ' }).text.startsWith('Esenlikler.\n'));

  for (const tur of ['yeni', 'davet', 'mevcut']) {
    const m = renderHosgeldinEmail({ ad: '<img src=x onerror=1> Ali', tur, siteAdresi: 'ornek.com' });
    assert.ok(!m.html.includes('<img src=x'), `${tur}: ad HTML olarak gömüldü`);
    assert.match(m.html, /https:\/\/www\.okamihub\.com\/img\/eposta\/okami-logo-acik-v2\.png/, `${tur}: logo mutlak PNG değil`);
    assert.ok(!/\.svg/.test(m.html), `${tur}: SVG logo Gmail/Outlook'ta görünmez`);
    assert.match(m.html, /<!--\[if mso\]><table role="presentation" width="600"/, `${tur}: Outlook genişlik sarmalı yok`);
    for (const govde of [m.html, m.text, m.subject]) {
      assert.ok(!govde.includes('—'), `${tur}: uzun tire var`);
      assert.ok(!/kanıt/i.test(govde), `${tur}: yasak kelime var`);
    }
  }
});

test('paragraf: kısa tireli sözcük bölünmüyor, uzun tireli alan adı bölünebilir kalıyor (dar ekranda taşmasın)', () => {
  assert.match(paragraf('bu e-postayı yanıtlayın'), /white-space:nowrap;">e-postayı</);
  assert.match(paragraf('bu e-postayı.'), /white-space:nowrap;">e-postayı\.</);
  assert.ok(!paragraf('çok-uzun-alan-adi-ornegi.com.tr için').includes('nowrap'), 'uzun alan adı bölünmez yapıldı');
});

test('ortak kabuk bütün auth e-postalarında: logo, düz metin, eski yeşil tema yok', () => {
  for (const purpose of ['verify-email', 'workspace-invite', 'reset-password', 'baska']) {
    const m = renderAuthEmail({ purpose, link: 'https://www.okamihub.com/x?token=abc' });
    assert.match(m.html, /okami-logo-acik-v2\.png/, `${purpose}: logo yok`);
    assert.ok(!m.html.includes('#0f766e'), `${purpose}: eski yeşil tema kalmış`);
    assert.ok(m.text.includes('https://www.okamihub.com/x?token=abc'), `${purpose}: düz metinde bağlantı yok`);
  }
});

test('mailer: gönderen adı Okami, yanıt adresi okunan kutu, SMTP zaman aşımları açık', () => {
  const posta = buildMailOptions({ to: 'a@x.co', purpose: 'verify-email', link: 'https://x' });
  assert.match(String(posta.from), /^Okami /, 'gönderen adı eski "GEO SaaS" kalmış');
  assert.equal(posta.replyTo, 'info@okamihub.com', 'yanıt noreply adresine dönüyor');
  const kaynak = readFileSync(new URL('../services/mailer.js', import.meta.url), 'utf8');
  for (const anahtar of ['connectionTimeout', 'greetingTimeout', 'socketTimeout']) {
    assert.match(kaynak, new RegExp(`${anahtar}:`), `${anahtar} yok; SMTP takılınca nöbet turu saatlere uzar`);
  }
});

test('logo Next tarafında (Express CORP başlığına takılmasın) ve gerçekten PNG', () => {
  const dosya = readFileSync(new URL('../landing/public/img/eposta/okami-logo-acik-v2.png', import.meta.url));
  assert.deepEqual([...dosya.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
});

test('maskeleme adresin tamamını yazmıyor', () => {
  assert.equal(adresiMaskele('kadir@gmail.com'), 'ka***@gmail.com');
  assert.equal(adresiMaskele('bozuk'), '***');
});

/* ─────────────── deneme sayacı ve sağlayıcı arızası (09-16 doğrulama) ─────────────── */

test('deneme sayacı YALNIZ alıcıya özgü kalıcı reddi sayıyor; MAKS_DENEME dolunca satır bırakılıyor', async () => {
  prisma.__seed('user', [kullanici()]);
  const red = sahteGonder({ delivered: false, configured: true, error: '550 5.1.1 mailbox unavailable', kod: 550, komut: 'RCPT TO' });
  for (let i = 0; i < MAKS_DENEME; i += 1) {
    const s = await hosgeldinGonder('u1', { gonder: red, simdi: sonraDk(i * (KIRA_DK + 1)) });
    assert.equal(s.neden, 'alici-reddi');
  }
  assert.equal((await satir('u1')).hosgeldinDenemeSayisi, MAKS_DENEME);

  const saglam = sahteGonder();
  const sonra = await hosgeldinGonder('u1', { gonder: saglam, simdi: sonraDk(MAKS_DENEME * (KIRA_DK + 1)) });
  assert.equal(sonra.durum, 'atlandi', 'deneme hakkı bitmiş ölü posta kutusu yeniden denendi');

  assert.equal(kaliciAliciReddi({ komut: 'RCPT TO', kod: 450 }), false, 'geçici red kalıcı sayıldı');
  assert.equal(kaliciAliciReddi({ komut: 'MAIL FROM', kod: 553 }), false, 'gönderen reddi kullanıcıya yazıldı');
  assert.equal(kaliciAliciReddi({ komut: 'AUTH PLAIN', kod: 535 }), false);
});

test('sağlayıcı geneli arıza (sigorta tetiklense de) kimsenin deneme hakkını tüketmiyor; arıza bitince herkese gidiyor', async () => {
  prisma.__seed('user', Array.from({ length: 6 }, (_, i) => (
    kullanici({ id: `k${i}`, email: `k${i}@x.co`, workspaceId: `w${i}`, createdAt: onceDk(70 + i) })
  )));
  const ariza = sahteGonder({ delivered: false, configured: true, error: '535 Authentication failed', kod: 535, komut: 'AUTH PLAIN' });
  const saat = () => 0;
  for (let tur = 0; tur < 10; tur += 1) {
    sogumayiSifirla();
    await hosgeldinSupur({ gonder: ariza, simdi: sonraDk(tur * (KIRA_DK + 1)), bekle: bekleme, saat });
  }
  const satirlar = await prisma.user.findMany({});
  assert.ok(satirlar.every((s) => s.hosgeldinDenemeSayisi === 0), 'SMTP arızası deneme hakkı tüketti; arıza bitince mektup gitmezdi');

  sogumayiSifirla();
  const saglam = sahteGonder();
  const iyilesti = await hosgeldinSupur({ gonder: saglam, simdi: sonraDk(10 * (KIRA_DK + 1)), bekle: bekleme, saat });
  assert.equal(iyilesti.gonderilen, 6);
});

test('sınır: tam 3 gün önce açılmış hesap nöbette seçilir, toplu betikte seçilmez; 2 dakikalık davetli hiçbirinde yok', async () => {
  const sinir = new Date(SIMDI.getTime() - 3 * GUN);
  prisma.__seed('user', [
    kullanici({ id: 'sinir', email: 'sinir@x.co', workspaceId: 'w1', createdAt: sinir, emailVerifiedAt: sinir }),
    kullanici({ id: 'davetli', email: 'davetli@x.co', workspaceId: 'w2', createdAt: onceDk(2), emailVerifiedAt: onceDk(2) }),
  ]);
  const toplu = sahteGonder();
  const t = await hosgeldinToplu({ gonder: toplu, uygula: true, bekle: bekleme, simdi: SIMDI });
  assert.equal(t.secilen, 0, 'toplu betik nöbetin kümesine girdi');
  const nobet = sahteGonder();
  await hosgeldinSupur({ gonder: nobet, simdi: SIMDI, bekle: bekleme });
  assert.deepEqual(nobet.cagrilar.map((p) => p.to), ['sinir@x.co'], 'kümeler arasında boşluk ya da çakışma var');
});

test('toplu kuru koşu gidecek mektubun konusunu ve metnini kişisel veri olmadan gösteriyor', async () => {
  const sonuc = await hosgeldinToplu({ gonder: sahteGonder(), simdi: SIMDI });
  assert.equal(sonuc.ornekKonu, 'Okami’den kısa bir not');
  assert.match(sonuc.ornekMetin, /^Esenlikler\.\n/);
});

test('betik: gerçek gönderen adını basıyor, nöbet kapalıyken yanıltmıyor, durdurulunca 0 ile çıkmıyor', () => {
  const kaynak = readFileSync(new URL('../scripts/ops/hosgeldin-toplu.js', import.meta.url), 'utf8');
  assert.ok(!/env\.MAIL_FROM_NAME/.test(kaynak), 'kuru koşu MAIL_FROM_NAME basıyor ama mektup kurucu adıyla gidiyor');
  assert.match(kaynak, /MEKTUP_GONDEREN_ADI/);
  assert.match(kaynak, /HOSGELDIN_EPOSTASI === 'false'/);
  assert.match(kaynak, /process\.exitCode = 1/);
});

test('worker kapanışı, BullMQ işlerini kapatmadan ÖNCE hoş geldin nöbetini durduruyor', () => {
  const worker = readFileSync(new URL('../services/queue/worker.js', import.meta.url), 'utf8');
  const kapanis = worker.slice(worker.indexOf('async function shutdown'));
  const dur = kapanis.indexOf('getHosgeldinTask()?.stop()');
  const kapat = kapanis.indexOf('workers.map((w) => w.close())');
  assert.ok(dur > -1, 'kapanışta hoş geldin nöbeti durdurulmuyor; kapanış sırasında yeni tur başlayabilir');
  assert.ok(kapat > -1 && dur < kapat, 'nöbet BullMQ kapanışından sonra durduruluyor');
});

test('Next yapılandırması logoya CORP başlığı eklemiyor (eklenirse web postada logo sessizce kırılır)', () => {
  const next = readFileSync(new URL('../landing/next.config.ts', import.meta.url), 'utf8');
  assert.ok(!/Cross-Origin-Resource-Policy/i.test(next));
});
