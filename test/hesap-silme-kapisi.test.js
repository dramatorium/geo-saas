/**
 * HESAP SİLME: E-POSTA DOĞRULAMASI İSTEMİYOR, PAROLA İSTİYOR.
 *
 * ⚠️⚠️ KULLANICI KARARI (08-18): "hesap silmek için e-posta doğrulamasına gerek
 *    olmamalı". Uç sıkı `authenticate` altındaydı, yani hesabını açıp
 *    doğrulama bağlantısına tıklamamış kullanıcı KENDİ verisiyle kilitli
 *    kalıyordu.
 *
 * ⚠️⚠️ GEVŞETMEYİ MÜMKÜN KILAN ŞEY PAROLA KAPISI. Sıkı kapının gerekçesi
 *    "doğrulanmamış adres başkasının adresi olabilir" ve bu gerekçe silmede
 *    TERS YÖNDE çalışıyor: doğrulanmamış hesap kendi kendine kaydolmuştur,
 *    içinde yalnız kendi verisi vardır; üstelik silinebilmesi o adresin gerçek
 *    sahibini serbest bırakır. Ama bunların hiçbiri parola kapısı olmadan
 *    geçerli olmazdı. Bu dosya İKİSİNİ BİRDEN kilitliyor: doğrulama şart
 *    DEĞİL, parola ŞART.
 *
 * ⚠️ Aynı gerekçeyle başka bir ucu gevşeten biri buraya bakmalı: parola
 *    istemeyen bir uçta bu akıl yürütme geçerli değil.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { readFileSync } from 'node:fs';
import prisma from '../services/db/prisma.js';
import { deleteOwnAccount } from '../controllers/authController.js';

const WS = 'ws-silme';
const USER = 'u-silme';
const PAROLA = 'DogruParola123!';

function yanit() {
  const y = { kod: null, govde: null };
  return {
    y,
    res: { status(k) { y.kod = k; return this; }, json(g) { y.govde = g; return this; } },
  };
}

function kullaniciEkle({ emailVerifiedAt = null, role = 'CLIENT' } = {}) {
  prisma.__seed('user', [{
    id: USER, email: 'a@b.com', password: bcrypt.hashSync(PAROLA, 4),
    workspaceId: WS, role, sessionVersion: 0, emailVerifiedAt,
  }]);
}

async function sil({ password }) {
  const { res, y } = yanit();
  try {
    await deleteOwnAccount({ user: { sub: USER }, body: { password }, ip: '203.0.113.1' }, res);
    return { kod: y.kod || 200, govde: y.govde };
  } catch (hata) {
    return { kod: hata.statusCode || 500, hata };
  }
}

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'W', plan: 'FREE', planSource: 'MANUAL' }]);
});

/* ─────────────── asıl karar ─────────────── */

test('⚠️⚠️ DOGRULANMAMIS kullanici KENDI hesabini SILEBILIYOR', async () => {
  /* Kullanıcı isteğinin ta kendisi. Bu düşerse hesabını açıp doğrulamamış
     herkes kendi verisiyle kilitli kalır. */
  kullaniciEkle({ emailVerifiedAt: null });

  const sonuc = await sil({ password: PAROLA });

  assert.equal(sonuc.kod, 200, 'dogrulanmamis kullanici hesabini silemedi');
  assert.equal(sonuc.govde.deleted, true);
  assert.equal(await prisma.user.findUnique({ where: { id: USER } }), null, 'kullanici silinmemis');
});

test('⚠️⚠️ ROTA KAPISI gevsek olan, sertligi kaynaktan olcuyorum', async () => {
  /* Denetleyici testi tek başına yetmiyor: kapı ROTADA duruyor ve denetleyici
     onu hiç görmüyor. Rota sıkı kapıya geri alınırsa yukarıdaki test yeşil
     kalır ama kullanıcı yine silemez, yani nöbetçi sessizce boşalır. */
  const rota = readFileSync(new URL('../routes/auth.js', import.meta.url), 'utf8');
  const satir = rota.split('\n').find((s) => s.includes("router.delete('/me'"));
  assert.ok(satir, 'DELETE /me rotasi bulunamadi');
  assert.match(satir, /authenticateOnboarding/, 'DELETE /me hala SIKI kapida (dogrulama istiyor)');
});

/* ─────────────── gevşetmeyi mümkün kılan kapı ─────────────── */

test('⚠️⚠️ PAROLA KAPISI YERINDE: yanlis parolayla silinmiyor', async () => {
  /* Doğrulama kapısını kaldırmayı meşru kılan tek şey bu. Bu düşerse uç,
     yalnızca ele geçmiş bir erişim jetonuyla hesap silmeye açılır. */
  kullaniciEkle({ emailVerifiedAt: null });

  const sonuc = await sil({ password: 'yanlis-parola' });

  assert.equal(sonuc.kod, 401);
  assert.ok(await prisma.user.findUnique({ where: { id: USER } }), 'yanlis parolayla hesap SILINDI');
});

test('⚠️ PAROLA BOSSA silinmiyor', async () => {
  kullaniciEkle({ emailVerifiedAt: null });
  const sonuc = await sil({ password: '' });
  assert.equal(sonuc.kod, 401);
  assert.ok(await prisma.user.findUnique({ where: { id: USER } }));
});

/* ─────────────── değişmeyen davranışlar ─────────────── */

test('DOGRULANMIS kullanici da silebiliyor (regresyon)', async () => {
  kullaniciEkle({ emailVerifiedAt: new Date() });
  const sonuc = await sil({ password: PAROLA });
  assert.equal(sonuc.kod, 200);
});

test('⚠️ SON ADMIN silinemiyor (dogrulamadan bagimsiz)', async () => {
  /* Bu koruma parola kapısıyla birlikte duruyor ve gevşetmeden etkilenmiyor. */
  kullaniciEkle({ emailVerifiedAt: null, role: 'ADMIN' });

  const sonuc = await sil({ password: PAROLA });

  assert.equal(sonuc.kod, 400);
  assert.match(String(sonuc.hata?.message || ''), /Son ADMIN/i);
  assert.ok(await prisma.user.findUnique({ where: { id: USER } }));
});

test('⚠️ PAYLASILAN workspace te BASKASININ verisi silinmiyor', async () => {
  /* Doğrulanmamış kullanıcı tek başına kaydolmuş olur, ama kural yine de
     ölçülüyor: silme başkasının verisine dokunmamalı. */
  kullaniciEkle({ emailVerifiedAt: null });
  prisma.__seed('user', [{
    id: 'u-diger', email: 'c@d.com', password: bcrypt.hashSync('x', 4),
    workspaceId: WS, role: 'CLIENT', sessionVersion: 0, emailVerifiedAt: new Date(),
  }]);

  const sonuc = await sil({ password: PAROLA });

  assert.equal(sonuc.kod, 200);
  assert.equal(sonuc.govde.workspaceDeleted, false, 'paylasilan workspace silinmis');
  assert.ok(await prisma.workspace.findUnique({ where: { id: WS } }), 'workspace gitmis');
  assert.ok(await prisma.user.findUnique({ where: { id: 'u-diger' } }), 'diger kullanici silinmis');
});

test('TEK kullanicida workspace de siliniyor (davranis degismedi)', async () => {
  kullaniciEkle({ emailVerifiedAt: null });
  const sonuc = await sil({ password: PAROLA });
  assert.equal(sonuc.govde.workspaceDeleted, true);
  assert.equal(await prisma.workspace.findUnique({ where: { id: WS } }), null);
});

/* ─────────────── politika belgesi ─────────────── */

test('⚠️ MERKEZI POLITIKA LISTESI guncel', async () => {
  /* `middleware/auth.js` kendi notunda bu listenin "politikanın TEK doğru
     kaynağı" olduğunu yazıyor ve iki kez bayatladığını da kaydediyor. Liste
     `DELETE /api/auth/me`yi hâlâ sıkı tarafta gösterirse, kapsam daraltma turu
     yapan biri kapıyı geri sıkar ve kullanıcı yine silemez. */
  const kaynak = readFileSync(new URL('../middleware/auth.js', import.meta.url), 'utf8');
  const bas = kaynak.indexOf('SIKI KALANLAR ve NEDEN');
  assert.notEqual(bas, -1, 'siki liste bulunamadi');

  /* ⚠️ YALNIZ LİSTE SATIRLARI okunuyor, blok tamamı değil. İlk yazımda 400
     karakterlik pencere alıyordum ve kendi eklediğim "listeden çıkarıldı"
     gerekçesini yakalıyordu; orada da uç adı geçiyor ama tam tersi anlamda.
     Liste, başlıktan sonraki girintili uç satırları; bir sonraki ⚠️ ile
     bitiyor. */
  const kalan = kaynak.slice(bas);
  const liste = kalan.slice(0, kalan.indexOf('⚠️'));
  assert.ok(liste.includes('/api/admin/*'), 'liste dogru yerden kesilmedi');
  assert.ok(
    !/DELETE\s+\/api\/auth\/me/.test(liste),
    'DELETE /api/auth/me hala SIKI listesinde yaziyor; liste bayat',
  );

  /* ⚠️ İKİNCİ BAYAT YER: `routes/auth.js` de kendi özet cümlesinde "hesap
     silme" sıkı diyordu. Aynı politikanın iki yerde yazılı olması bu deponun
     bilinen sürüklenme kaynağı (dosyanın kendi notu iki kez bayatladığını
     kaydediyor); ikisi de ölçülüyor. */
  const rota = readFileSync(new URL('../routes/auth.js', import.meta.url), 'utf8');
  const ozet = rota.slice(rota.indexOf('ALTTAKİLER SIKI KALIYOR'));
  const ozetSatirlari = ozet.slice(0, ozet.indexOf('⚠️'));
  assert.ok(
    !/hesap silme/i.test(ozetSatirlari),
    'routes/auth.js ozet cumlesi hala "hesap silme" yi siki gosteriyor; bayat',
  );
});
