/**
 * Workspace daveti (C1): token hash + tek-kullanım + rol-indirgeme güvenliği +
 * accept akışı (mevcut workspace'e CLIENT olarak katılma).
 *
 * ⚠️⚠️ 2026-08-28: BU DOSYA ARTIK BİR HESAP ÖN-ELE GEÇİRME AÇIĞINI DA KOLLUYOR.
 *    Ölçülen zincir şuydu:
 *      1. saldırgan kendi hesabını açıp doğruluyor,
 *      2. `POST /api/auth/invite` ile KENDİ workspace'ine, KURBANIN adresine
 *         pinli (ya da pinsiz) bir davet üretiyor ve jetonu API yanıtından
 *         ELİNE ALIYOR,
 *      3. daveti kendisi kabul ediyor: kurbanın adresine ait `User` satırı
 *         saldırganın bildiği bir parolayla, `emailVerifiedAt` DOLU ve
 *         saldırganın `workspaceId`'sinde açılıyor,
 *      4. kurban artık kaydolamıyor (409) ve hesabı devraldığında saldırganın
 *         workspace'inin İÇİNDE kalıyor: eklediği her site ve rapor
 *         workspace kapsamlı uçlardan saldırgana görünüyor,
 *      5. kurban "Google ile devam et" dediğinde `services/auth/googleHesap.js`
 *         `emailVerifiedAt` dolu olduğu için ön-ele geçirme savunmasını
 *         ATLIYOR: parola silinmiyor, `sessionVersion` artmıyor, refresh
 *         token'lar iptal edilmiyor. Saldırganın parolası ayakta kalıyor.
 *
 *    ⚠️ E-POSTA PİNİ TEK BAŞINA ÇÖZMÜYOR: pini de saldırgan koyuyor.
 *       Çözen tek şey JETONUN YALNIZ DAVET EDİLEN POSTA KUTUSUNA ULAŞMASI.
 *       Bu yüzden aşağıdaki üç değişmez BİRLİKTE anlam taşıyor ve üçü birden
 *       kollanıyor: (a) pin zorunlu, (b) jeton üretimde yanıta konmuyor,
 *       (c) davet postası davet edilen adrese gidiyor.
 *
 *    ⚠️ `emailVerifiedAt`in kabul anında yazılması (b) ve (c)'ye BAĞLI. Jeton
 *       yanıta geri konursa o satır bir güvenlik açığına dönüşür; bu yüzden
 *       ikisi ayrı testlerde değil, aynı dosyada ve birbirine atıfla duruyor.
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import prisma from '../services/db/prisma.js';
import { issueWorkspaceInvite, findValidInvite } from '../services/auth/workspaceInvites.js';
import { createWorkspaceInvite, acceptWorkspaceInvite } from '../controllers/authController.js';
import { mockReq, mockRes } from './helpers/http.js';

const AUTH_CTRL = readFileSync(new URL('../controllers/authController.js', import.meta.url), 'utf8');
const AUTH_ROUTES = readFileSync(new URL('../routes/auth.js', import.meta.url), 'utf8');

/** Yorumları atar: iddialar yalnız GERÇEK kod üzerinde kurulsun. */
function kaynak(metin) {
  return metin.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

/** Bir fonksiyonun gövdesini süslü parantez sayarak çıkarır (regex yerine). */
function fonksiyonGovdesi(metin, ad) {
  const bas = metin.indexOf(`export async function ${ad}(`);
  assert.notEqual(bas, -1, `${ad} bulunamadı`);
  const acik = metin.indexOf('{', bas);
  let derinlik = 0;
  for (let i = acik; i < metin.length; i += 1) {
    if (metin[i] === '{') derinlik += 1;
    else if (metin[i] === '}') {
      derinlik -= 1;
      if (derinlik === 0) return metin.slice(bas, i + 1);
    }
  }
  throw new Error(`${ad} gövdesi kapanmıyor`);
}

beforeEach(() => prisma.__reset());

test('issueWorkspaceInvite + findValidInvite: ham token saklanmaz, geçerli davet bulunur', async () => {
  prisma.__seed('workspace', [{ id: 'ws1', name: 'W', plan: 'AGENCY' }]);
  const { rawToken, id } = await issueWorkspaceInvite({ workspaceId: 'ws1', email: 'davetli@x.co' });
  const row = prisma.workspaceInvite.rows.find((r) => r.id === id);
  assert.notEqual(row.tokenHash, rawToken); // yalnız hash saklanır
  const valid = await findValidInvite(rawToken);
  assert.equal(valid.workspaceId, 'ws1');
  assert.equal(valid.role, 'CLIENT');
  assert.equal(await findValidInvite('yanlis'), null);
});

test('issueWorkspaceInvite: ADMIN rolü CLIENT\'e indirilir (çok-tenant sızıntısı önlenir)', async () => {
  prisma.__seed('workspace', [{ id: 'ws1', name: 'W', plan: 'FREE' }]);
  const { rawToken } = await issueWorkspaceInvite({ workspaceId: 'ws1', role: 'ADMIN', email: 'davetli@x.co' });
  assert.equal((await findValidInvite(rawToken)).role, 'CLIENT');
});

test('createWorkspaceInvite: workspace yoksa 400', async () => {
  await assert.rejects(
    createWorkspaceInvite(mockReq({ user: { sub: 'u1' }, body: { email: 'a@x.co' } }), mockRes()),
    /workspace gerekli/,
  );
});

test('⚠️⚠️ createWorkspaceInvite: E-POSTA ZORUNLU (pinsiz davet açık çekti)', async () => {
  prisma.__seed('workspace', [{ id: 'ws1', name: 'W', plan: 'AGENCY' }]);
  await assert.rejects(
    createWorkspaceInvite(mockReq({ user: { sub: 'u1', workspaceId: 'ws1' } }), mockRes()),
    /e-posta adresi gerekli/i,
    'pinsiz davet üretilebiliyor: saldırgan kabul anında kurbanın adresini yazar',
  );
});

test('⚠️⚠️ createWorkspaceInvite: davet DAVET EDİLEN ADRESE postalanıyor', async () => {
  prisma.__seed('workspace', [{ id: 'ws1', name: 'W', plan: 'AGENCY' }]);
  const res = mockRes();
  await createWorkspaceInvite(mockReq({ user: { sub: 'u1', workspaceId: 'ws1' }, body: { email: 'davetli@x.co' } }), res);

  /* Süitte SMTP bilerek kapalı (test/setup.js), yani gönderim log'a düşüyor.
     Burada ölçülen şey teslim değil, çağrının YAPILDIĞI ve sonucun DÜRÜSTÇE
     raporlandığı: panel "davet gönderildi" derken yalan söylememeli. */
  assert.equal(res.body.davetGonderildi, false, 'SMTP kapalıyken gönderildi denmemeli');
  assert.equal(res.body.emailDelivery.configured, false);
  assert.ok(res.body.expiresAt, 'davetin son kullanma tarihi dönmüyor');

  const govde = kaynak(fonksiyonGovdesi(AUTH_CTRL, 'createWorkspaceInvite'));
  assert.match(govde, /sendEmail\(/, 'davet postası hiç gönderilmiyor');
  assert.match(
    govde,
    /to:\s*email\b/,
    'davet postası davet EDİLEN adrese gitmiyor; saldırgan jetonu kendi kutusuna aldırabilir',
  );
  assert.match(govde, /purpose:\s*'workspace-invite'/, 'davet postası kendi şablonunu kullanmıyor');
});

test('⚠️⚠️⚠️ createWorkspaceInvite: HAM JETON ÜRETİMDE YANITA KONMUYOR', () => {
  const govde = kaynak(fonksiyonGovdesi(AUTH_CTRL, 'createWorkspaceInvite'));
  const yanit = govde.slice(govde.indexOf('res.status('));
  assert.ok(yanit, 'yanıt bloğu bulunamadı');

  /* ⚠️ `devTokenPayload(...)` çağrısı ölçümden ÇIKARILIYOR: jeton oradan
     geçmek ZORUNDA (prod'da boş nesne döner). Çıkarmazsak aşağıdaki iki
     `doesNotMatch` onun içindeki `token: rawToken`e takılır ve test kendi
     izin verdiği yolu kusur sanar. */
  const kosulsuz = yanit.replace(/\.\.\.devTokenPayload\([\s\S]*?\}\)/g, '');

  /* ⚠️ `devTokenPayload` prod'da BOŞ NESNE döner (authController başındaki
     yardımcı). Jeton/link yalnız onun içinden geçebilir; koşulsuz konursa
     yukarıdaki ön-ele geçirme zinciri aynen geri gelir. */
  assert.doesNotMatch(
    kosulsuz,
    /(^|[^a-zA-Z])token:\s*rawToken/,
    'ham jeton yanıta KOŞULSUZ konmuş: daveti üreten kişi jetonu eline alır ve daveti kendisi kabul edebilir',
  );
  assert.doesNotMatch(
    kosulsuz,
    /(^|[^a-zA-Z])link,/,
    'davet linki yanıta KOŞULSUZ konmuş: jetonu taşıyor, ham jetonla aynı şey',
  );
  assert.match(
    yanit,
    /devTokenPayload\(\{[^}]*rawToken/,
    'jeton geliştirme yolunda `devTokenPayload` ile dönmüyor; testler ve yerel akış kırılır',
  );
});

test('⚠️ POST /api/auth/invite hız sınırlı (posta gönderiyor)', () => {
  const satir = kaynak(AUTH_ROUTES)
    .split('\n')
    .find((l) => l.includes("router.post('/invite'"));
  assert.ok(satir, '/invite rotası bulunamadı');
  assert.match(
    satir,
    /authLimiter/,
    '/invite limitsiz: kısıtsız bırakılırsa posta bombardımanı ve jeton çöplüğü üretir',
  );
});

test('acceptWorkspaceInvite: geçerli davet → kullanıcı workspace\'e CLIENT olarak katılır + tek-kullanım', async () => {
  prisma.__seed('workspace', [{ id: 'ws1', name: 'W', plan: 'AGENCY' }]);
  const { rawToken, id } = await issueWorkspaceInvite({ workspaceId: 'ws1', email: 'yeni@x.co' });
  const res = mockRes();
  await acceptWorkspaceInvite(mockReq({ body: { token: rawToken, email: 'yeni@x.co', password: 'password123' } }), res);
  assert.equal(res.body.workspaceId, 'ws1');
  assert.ok(res.body.token && res.body.refreshToken);
  const u = prisma.user.rows.find((r) => r.email === 'yeni@x.co');
  assert.equal(u.workspaceId, 'ws1');
  assert.equal(u.role, 'CLIENT');
  /* ⚠️ Doğrulanmış sayılıyor ve dayanağı jetonun gizliliği: jeton yalnız bu
     adrese postalandığı için kabul eden kişi o kutunun sahibidir. Dayanak
     yukarıdaki "HAM JETON ÜRETİMDE YANITA KONMUYOR" testiyle birlikte ayakta. */
  assert.ok(u.emailVerifiedAt, 'davet kabulü posta kutusu sahipliğini gösteriyor, bayrak yazılmalı');
  assert.ok(prisma.workspaceInvite.rows.find((r) => r.id === id).acceptedAt); // tek-kullanım
  // ikinci kabul reddedilir (accepted)
  await assert.rejects(
    acceptWorkspaceInvite(mockReq({ body: { token: rawToken, email: 'yeni@x.co', password: 'password123' } }), mockRes()),
    /geçersiz veya süresi/,
  );
});

test('⚠️⚠️ acceptWorkspaceInvite: PİNSİZ davet REDDEDİLİYOR (eski satırlar dâhil)', async () => {
  prisma.__seed('workspace', [{ id: 'ws1', name: 'W', plan: 'AGENCY' }]);
  /* `createWorkspaceInvite` artık pinsiz davet üretmiyor, ama veritabanında
     08-28 ÖNCESİNDEN kalma pinsiz satırlar durabilir. Kapı fail-closed. */
  const { rawToken } = await issueWorkspaceInvite({ workspaceId: 'ws1' });
  await assert.rejects(
    acceptWorkspaceInvite(mockReq({ body: { token: rawToken, email: 'kurban@sirket.com', password: 'password123' } }), mockRes()),
    /geçersiz veya süresi/,
    'pinsiz davet kabul edildi: kabul eden adresi kendisi yazabiliyor',
  );
  assert.equal(prisma.user.rows.find((r) => r.email === 'kurban@sirket.com'), undefined);
});

test('⚠️ acceptWorkspaceInvite: BAŞKA adresle kabul edilemiyor', async () => {
  prisma.__seed('workspace', [{ id: 'ws1', name: 'W', plan: 'AGENCY' }]);
  const { rawToken } = await issueWorkspaceInvite({ workspaceId: 'ws1', email: 'davetli@x.co' });
  await assert.rejects(
    acceptWorkspaceInvite(mockReq({ body: { token: rawToken, email: 'baska@x.co', password: 'password123' } }), mockRes()),
    /farklı bir e-posta/,
  );
});

test('acceptWorkspaceInvite: geçersiz token → 400; mevcut email → 409', async () => {
  prisma.__seed('workspace', [{ id: 'ws1', name: 'W', plan: 'FREE' }]);
  prisma.__seed('user', [{ id: 'u1', email: 'var@x.co', password: 'x', role: 'CLIENT', workspaceId: 'ws1' }]);
  await assert.rejects(acceptWorkspaceInvite(mockReq({ body: { token: 'yok', email: 'a@x.co', password: 'password123' } }), mockRes()), /geçersiz veya süresi/);
  const { rawToken } = await issueWorkspaceInvite({ workspaceId: 'ws1', email: 'var@x.co' });
  await assert.rejects(acceptWorkspaceInvite(mockReq({ body: { token: rawToken, email: 'var@x.co', password: 'password123' } }), mockRes()), /zaten kayıtlı/);
});
