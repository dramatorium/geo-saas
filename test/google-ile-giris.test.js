/**
 * Google ile kaydol/giriş.
 *
 * Testlerin ağırlığı TEK BİR SORUDA: "Google'ın doğruladığı bir e-posta, bizde
 * zaten parolayla kayıtlıysa ne olur?" Naif cevap (koşulsuz bağla) pre-hijacking
 * saldırısına açık; aşırı cevap (her bağlamada parolayı sil) meşru kullanıcıyı
 * cezalandırıyor. Aşağıdaki testler ikisinin arasındaki kuralı kilitliyor.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import prisma from '../services/db/prisma.js';
import {
  LOGIN_SCOPE,
  buildLoginConsentUrl,
  normalizeGoogleProfile,
  exchangeCodeForGoogleProfile,
  resolveLoginRedirectUri,
} from '../services/auth/googleAuth.js';
import { googleHesabiCoz } from '../services/auth/googleHesap.js';
import { resolveRedirectUri as gscRedirectUri } from '../services/gsc/oauth.js';

beforeEach(() => prisma.__reset());

/* ─────────────── onay URL'i ─────────────── */

test('onay URL`i GİRİŞ kapsamını istiyor, Search Console kapsamını DEĞİL', () => {
  const url = new URL(buildLoginConsentUrl({ state: 's1', clientId: 'cid', redirectUri: 'https://x/cb' }));
  assert.equal(url.searchParams.get('scope'), LOGIN_SCOPE);
  assert.ok(!url.searchParams.get('scope').includes('webmasters'), 'giriş akışı Search Console yetkisi istememeli');
  assert.equal(url.searchParams.get('state'), 's1');
});

test('⚠️⚠️ onay URL`i `offline` + `consent` KULLANMIYOR', () => {
  /* GSC'nin `buildConsentUrl`i ikisini de sabitliyor çünkü orada REFRESH TOKEN
     şart (nöbet kullanıcı yokken senkron ediyor). Girişte refresh token'a
     ihtiyaç YOK ve o iki parametre iki zarar verirdi: `prompt=consent` her
     girişte onay ekranını yeniden gösterir ("tek tıkla gir" vaadi biter),
     `access_type=offline` istemediğimiz bir refresh token alıp saklamadan
     çöpe atmamıza yol açar (gereksiz yetki penceresi). */
  const url = new URL(buildLoginConsentUrl({ state: 's', clientId: 'c', redirectUri: 'https://x/cb' }));
  assert.equal(url.searchParams.get('access_type'), 'online');
  assert.equal(url.searchParams.get('prompt'), 'select_account');
});

test('⚠️ giriş redirect URI`i GSC`ninkiyle AYNI DEĞİL', () => {
  /* Google `code`u yalnız isteği başlatan `redirect_uri`ye geri veriyor. Tek URI
     kullanılsaydı giriş denemesi GSC callback'ine düşer, oradaki `state`
     `purpose:'gsc-oauth'` beklediği için 400 alırdı. */
  assert.notEqual(resolveLoginRedirectUri(), gscRedirectUri());
  assert.match(resolveLoginRedirectUri(), /\/api\/auth\/google\/callback$/);
});

/* ─────────────── profil doğrulaması ─────────────── */

test('⚠️⚠️ DOĞRULANMAMIŞ e-posta REDDEDİLİYOR (kapının tamamı bu)', () => {
  /* Google Workspace hesaplarında doğrulanmamış e-posta mümkün. Kabul etmek,
     "Google e-postayı doğruladı" varsayımına dayanan TÜM hesap bağlama
     mantığını çürütür ve başkasının hesabına girme yolu açar. */
  for (const deger of [false, 'false', undefined, null, 0]) {
    const r = normalizeGoogleProfile({ sub: 's', email: 'a@b.c', email_verified: deger });
    assert.equal(r.ok, false, `email_verified=${JSON.stringify(deger)} kabul edildi`);
    assert.equal(r.kod, 'GOOGLE_EPOSTA_DOGRULANMAMIS');
  }
});

test('profil: sub ve email zorunlu, e-posta küçük harfe iniyor', () => {
  assert.equal(normalizeGoogleProfile({ email: 'a@b.c', email_verified: true }).kod, 'GOOGLE_SUB_YOK');
  assert.equal(normalizeGoogleProfile({ sub: 's', email_verified: true }).kod, 'GOOGLE_EPOSTA_YOK');
  const ok = normalizeGoogleProfile({ sub: 's', email: 'AD@Ornek.COM', email_verified: true, name: 'Ad Soyad' });
  assert.deepEqual({ ok: ok.ok, email: ok.email, name: ok.name }, { ok: true, email: 'ad@ornek.com', name: 'Ad Soyad' });
});

test('profil fotoğrafı yalnız https kabul ediyor', () => {
  assert.equal(normalizeGoogleProfile({ sub: 's', email: 'a@b.c', email_verified: true, picture: 'http://x/a.png' }).picture, null);
  assert.equal(normalizeGoogleProfile({ sub: 's', email: 'a@b.c', email_verified: true, picture: 'javascript:alert(1)' }).picture, null);
});

test('code takası: ağ enjekte edilebiliyor, hata sağlayıcı metnini SIZDIRMIYOR', async () => {
  const sahte = {
    post: async () => ({ data: { access_token: 'at' } }),
    get: async () => ({ data: { sub: 'g1', email: 'a@b.c', email_verified: true } }),
  };
  const ok = await exchangeCodeForGoogleProfile('kod', { requestFn: sahte, clientId: 'c', clientSecret: 's' });
  assert.equal(ok.ok, true);
  assert.equal(ok.sub, 'g1');

  const patlak = { post: async () => { throw new Error('client_id 12345.apps.googleusercontent.com gecersiz'); } };
  const hata = await exchangeCodeForGoogleProfile('kod', { requestFn: patlak, clientId: 'c', clientSecret: 's' });
  assert.equal(hata.ok, false);
  assert.equal(hata.kod, 'TOKEN_TAKASI_BASARISIZ');
});

/* ─────────────── hesap çözümü ─────────────── */

const PROFIL = { sub: 'g-123', email: 'yeni@ornek.com', name: 'Yeni Kullanıcı' };

test('yeni kullanıcı: FREE workspace + CLIENT rolü + parola YOK + e-posta doğrulanmış', async () => {
  const { user, yeni } = await googleHesabiCoz(PROFIL);
  assert.equal(yeni, true);
  assert.equal(user.role, 'CLIENT', 'ADMIN global süper-yönetici; buraya yazmak tüm workspace`leri açardı');
  assert.ok(user.workspaceId);
  assert.ok(user.emailVerifiedAt, 'Google doğruladı, ikinci bir doğrulama e-postası beklenmemeli');

  const ws = await prisma.workspace.findUnique({ where: { id: user.workspaceId } });
  assert.equal(ws.plan, 'FREE');
  const ham = await prisma.user.findUnique({ where: { id: user.id } });
  assert.equal(ham.password, null, 'Google hesabına uydurma parola hash`i yazılmamalı');
  assert.equal(ham.googleSub, PROFIL.sub);
});

test('ikinci giriş: `googleSub` ile bulunuyor, ikinci hesap AÇILMIYOR', async () => {
  const ilk = await googleHesabiCoz(PROFIL);
  const ikinci = await googleHesabiCoz(PROFIL);
  assert.equal(ikinci.yeni, false);
  assert.equal(ikinci.user.id, ilk.user.id);
  assert.equal((await prisma.user.findMany({ where: {} })).length, 1);
});

test('Google e-postası DEĞİŞSE bile aynı hesap (eşleşme `sub` üzerinden)', async () => {
  const ilk = await googleHesabiCoz(PROFIL);
  const sonra = await googleHesabiCoz({ ...PROFIL, email: 'yeni-adres@ornek.com' });
  assert.equal(sonra.user.id, ilk.user.id, 'e-posta değişince ikinci hesap doğdu, eski veri erişilemez kalırdı');
});

test('DOĞRULANMIŞ mevcut hesap: bağlanıyor ve PAROLA KORUNUYOR', async () => {
  /* Meşru kullanıcı: hesabını normal açtı, e-postasını doğruladı, bir gün
     Google ile girmeyi denedi. Parolasını yok etmek onu sebepsiz yere parola
     sıfırlamaya zorlardı. */
  prisma.__seed('user', [{
    id: 'u1', email: PROFIL.email, password: 'HASH', role: 'CLIENT',
    workspaceId: 'ws1', emailVerifiedAt: new Date(), sessionVersion: 3,
  }]);
  const { user, yeni, baglandi, parolaIptal } = await googleHesabiCoz(PROFIL);
  assert.deepEqual({ yeni, baglandi, parolaIptal }, { yeni: false, baglandi: true, parolaIptal: false });
  assert.equal(user.id, 'u1');
  const ham = await prisma.user.findUnique({ where: { id: 'u1' } });
  assert.equal(ham.password, 'HASH', 'doğrulanmış hesabın parolası korunmalı');
  assert.equal(ham.googleSub, PROFIL.sub);
  assert.equal(ham.sessionVersion, 3, 'oturumlar boşuna düşürülmemeli');
});

test('⚠️⚠️ DOĞRULANMAMIŞ mevcut hesap: PRE-HIJACKING savunması devreye giriyor', async () => {
  /* Saldırgan kurbanın e-postasıyla önceden parolalı bir hesap açar; posta
     kutusuna erişemediği için DOĞRULAYAMAZ ama hesap durur. Kurban Google ile
     girince biz onu o hesaba bağlarız; saldırgan parolayı bildiği için
     erişimini korur ve kurbanın verisini okur.
     Ayırt edici `emailVerifiedAt`: boşsa hesabı kimin açtığı BELİRSİZ. */
  prisma.__seed('user', [{
    id: 'u2', email: PROFIL.email, password: 'SALDIRGAN_HASH', role: 'CLIENT',
    workspaceId: 'ws2', emailVerifiedAt: null, sessionVersion: 7,
  }]);
  const { user, baglandi, parolaIptal } = await googleHesabiCoz(PROFIL);
  assert.equal(baglandi, true);
  assert.equal(parolaIptal, true, 'kullanıcıya söylenmesi gereken bir şey oldu');
  assert.equal(user.id, 'u2');

  const ham = await prisma.user.findUnique({ where: { id: 'u2' } });
  assert.equal(ham.password, null, 'squat eden hâlâ parolayla girebilir');
  assert.equal(ham.sessionVersion, 8, 'sessionVersion artmadı; saldırganın access token`ı canlı kalır');
  assert.ok(ham.emailVerifiedAt, 'Google doğruladı, artık doğrulanmış sayılmalı');
});

test('başka bir Google hesabına bağlı e-posta REDDEDİLİYOR', async () => {
  /* İki ayrı Google kimliğinin aynı hesabı ele geçirme yarışına girmesi
     anlamsız ve tehlikeli; sessizce üstüne yazmak yerine reddedip kullanıcıyı
     parolayla girişe yönlendiriyoruz. */
  prisma.__seed('user', [{
    id: 'u3', email: PROFIL.email, password: 'H', role: 'CLIENT',
    workspaceId: 'ws3', emailVerifiedAt: new Date(), googleSub: 'BASKA-SUB',
  }]);
  await assert.rejects(
    () => googleHesabiCoz(PROFIL),
    (err) => err.kod === 'GOOGLE_BASKA_HESABA_BAGLI',
  );
});

/* ─────────── PAROLASIZ HESABIN YAN ETKİLERİ ───────────
   `User.password` nullable olunca beş bcrypt çağrısı null'a hazır olmak zorunda.
   Hazır olmayan bir çağrı ya patlar ya da beklenmedik şekilde GEÇER; ikincisi
   çok daha pahalı. */

const { login, changePassword, deleteOwnAccount, disable2fa } = await import('../controllers/authController.js');
const { mockReq, mockRes } = await import('./helpers/http.js');

function googleKullanicisiEkle() {
  prisma.__seed('workspace', [{ id: 'wsg', name: 'G', plan: 'FREE' }]);
  prisma.__seed('user', [{
    id: 'ug', email: 'google@ornek.com', password: null, googleSub: 'g-xyz',
    role: 'CLIENT', workspaceId: 'wsg', emailVerifiedAt: new Date(), sessionVersion: 0,
  }]);
}

test('⚠️⚠️ PAROLASIZ hesap HİÇBİR parolayla giremiyor', async () => {
  /* `bcrypt.compare(x, null)` davranışına güvenilmiyor: kütüphane sürümüne göre
     fırlatabiliyor ya da reddedebiliyor. Kapı açıkça kodda.
     ⚠️ Mesaj bilerek GENEL: "bu hesap Google ile açılmış" demek hesabın
        varlığını ve sağlayıcısını sızdırır. */
  googleKullanicisiEkle();
  for (const deneme of ['', 'tahmin', 'null', 'undefined']) {
    await assert.rejects(
      () => login(mockReq({ body: { email: 'google@ornek.com', password: deneme }, ip: '1.2.3.4' }), mockRes()),
      (err) => err.statusCode === 401 || err.statusCode === 400,
      `"${deneme}" parolasıyla giriş reddedilmedi`,
    );
  }
});

test('parola isteyen üç işlem PASSWORD_NOT_SET ile çıkış yolunu gösteriyor', async () => {
  /* ⚠️ Kullanıcı KİLİTLİ KALMIYOR: "şifremi unuttum" akışı Google-only hesapta
     da çalışıyor (posta kutusu sahipliğini doğrulayıp parolayı kuruyor). Bu,
     hesap silme (KVKK) yolunun da açık kalmasını sağlıyor: önce parola kurulur,
     sonra silinir. Sessizce 401 dönmek kullanıcıyı çıkışsız bırakırdı. */
  for (const [ad, fn] of [['changePassword', changePassword], ['deleteOwnAccount', deleteOwnAccount], ['disable2fa', disable2fa]]) {
    googleKullanicisiEkle();
    const req = mockReq({
      body: { password: 'x', currentPassword: 'x', newPassword: 'YeniParola123!' },
      user: { sub: 'ug', role: 'CLIENT', workspaceId: 'wsg' },
      ip: '1.2.3.4',
    });
    await assert.rejects(
      () => fn(req, mockRes()),
      (err) => {
        assert.equal(err.statusCode, 409, `${ad} 409 dönmedi`);
        assert.equal(err.details?.code, 'PASSWORD_NOT_SET', `${ad} çıkış yolunu göstermiyor`);
        return true;
      },
    );
    prisma.__reset();
  }
});

test('PAROLALI hesap etkilenmedi (aşırı düzeltme yok)', async () => {
  /* Kapının kapsamı dar olmalı: parolası olan hesapta davranış birebir aynı
     kalmalı, yoksa null kontrolü mevcut girişleri kırardı. */
  const bcrypt = (await import('bcryptjs')).default;
  prisma.__seed('workspace', [{ id: 'wsp', name: 'P', plan: 'FREE' }]);
  prisma.__seed('user', [{
    id: 'up', email: 'parolali@ornek.com', password: await bcrypt.hash('DogruParola1!', 10),
    role: 'CLIENT', workspaceId: 'wsp', emailVerifiedAt: new Date(), sessionVersion: 0,
  }]);
  const res = mockRes();
  await login(mockReq({ body: { email: 'parolali@ornek.com', password: 'DogruParola1!' }, ip: '9.9.9.9' }), res);
  assert.ok(res.body?.token, 'parolalı hesap giriş yapamadı');
});

/* ─────────── HIZ SINIRI KOVASI ───────────
   Yeni bir uç eklemek kolay; yanlış kovaya koymak sessiz. */

test('⚠️ dönüş ayakları kimlik kovasını HARCAMIYOR', async () => {
  /* Bir Google girişi ÜÇ istek harcıyor, parolayla giriş BİR. Üçü de
     `authLimiter`da (10/dk, IP başına) olsaydı ortak IP'nin arkasındaki üçüncü
     kullanıcı 429 yerdi ve hata, düşebileceği EN KÖTÜ yere düşerdi: kullanıcı
     Google'da onayı çoktan vermiş olur.
     ⚠️ Gevşetme değil: pahalı yol (Google'a iki dış çağrı) yalnız geçerli bir
        `state` JWT'siyle açılıyor, onu da SADECE `/google` üretiyor ve o uç
        `authLimiter`da kalıyor. Asıl tavan yukarıda. */
  const { readFileSync } = await import('node:fs');
  const rota = readFileSync(new URL('../routes/auth.js', import.meta.url), 'utf8');

  const satir = (yol) => rota.split('\n').find((l) => l.includes(`'${yol}'`) && l.includes('router.'));
  assert.match(satir('/google'), /authLimiter/, 'başlatma kimlik kovasında kalmalı (asıl tavan orada)');
  for (const yol of ['/google/callback', '/google/exchange']) {
    const l = satir(yol);
    assert.match(l, /googleDonusLimiter/, `${yol} ayrı kovada değil`);
    assert.ok(!/\bauthLimiter\b/.test(l), `${yol} hâlâ kimlik kovasını harcıyor`);
  }

  /* Hiçbir uç limitleyicisiz kalmasın: `asyncHandler` doğrudan ikinci argümansa
     o uç sınırsızdır (bu depoda bir kez ölçüldü: onboarding durum ucu). */
  /* ⚠️ `/google/2fa` 08-20'de eklendi ve bu listeye KONMAMIŞTI; ölçüldü:
     `authLimiter` kaldırılınca tüm süit yeşil kalıyordu. Kod DENEMESİ kabul
     eden tek Google ucu bu, yani korumasını sessizce kaybedebilecek en pahalı
     uç da bu. Nöbetçinin kendi yorumu "aynı hata bir kez ölçüldü" diyor;
     ikinci kez aynı testin altında tekrarlandı. */
  for (const yol of ['/google', '/google/callback', '/google/exchange', '/google/2fa']) {
    assert.match(satir(yol), /Limiter,\s*asyncHandler/, `${yol} hız sınırsız`);
  }

  const limitler = readFileSync(new URL('../middleware/rateLimiters.js', import.meta.url), 'utf8');
  assert.match(limitler, /export const googleDonusLimiter = rateLimit\(/);
  /* Ayrı Redis ad alanı: aynı öneki paylaşsalardı kova ayrımı kâğıt üstünde
     kalır, sayaç yine ortak olurdu. */
  const onek = limitler.match(/googleDonusLimiter = rateLimit\(\{[\s\S]*?makeStore\('([^']+)'\)/)[1];
  const authOnek = limitler.match(/authLimiter = rateLimit\(\{[\s\S]*?makeStore\('([^']+)'\)/)[1];
  assert.notEqual(onek, authOnek, 'iki limitleyici AYNI Redis önekini kullanıyor, kova ayrımı sahte');
});

test('⚠️⚠️ `/google/2fa` KOD DENEME kovasında (dönüş kovasında DEĞİL)', () => {
  /* Dönüş ayakları kod denemiyor, o yüzden onların gevşek kovası (30/dk) buraya
     uymaz: bu uç kaba kuvvete açık tek Google ucu. */
  const rota = readFileSync(new URL('../routes/auth.js', import.meta.url), 'utf8');
  const satir = rota.split('\n').find((l) => l.includes("'/google/2fa'"));
  assert.ok(satir, '/google/2fa rotası yok');
  assert.match(satir, /authLimiter/, '/google/2fa dar kovada değil');
  assert.ok(!/googleDonusLimiter/.test(satir), '/google/2fa gevşek dönüş kovasına konmuş');
});
