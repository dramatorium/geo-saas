import { afterEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  aboneligiDegerlendir,
  basariliOdemeSayisi,
} from '../services/payments/abonelikYukseltme.js';

/* ——— İNDİRİMLİ DÖNEM → LİSTE PLANI GEÇİŞİ ———
 *
 * ⚠️⚠️ BU TESTİN KORUDUĞU ŞEY PARA. Giriş planı `recurrenceCount: 3` ile
 *    açılıyor; üçüncü ödemeden sonra yükseltme YAPILMAZSA abonelik iyzico
 *    tarafında EXPIRED olur ve karttan bir daha çekim yapılmaz. Panelde
 *    hiçbir şey "hata" göstermez — abonelik sadece "süresi doldu" der.
 *    Yani kusur sessizdir; onu ancak burada yakalayabiliriz.
 */

afterEach(() => mock.restoreAll());

const ABONELIK = {
  id: 'sub1',
  workspaceId: 'ws1',
  packageId: 'yapay-zeka-danismanlik',
  provider: 'iyzico',
  status: 'ACTIVE',
  subscriptionReferenceCode: 'ref-1',
  pricingPlanReferenceCode: 'giris-ref',
};

function bagimliliklar({ odeme = 0, listeRef = 'liste-ref', yukseltIzle = () => {} } = {}) {
  return {
    retrieveIyzicoSubscriptionDetail: async () => ({
      data: { orders: Array.from({ length: odeme }, () => ({ orderStatus: 'SUCCESS' })) },
    }),
    upgradeIyzicoSubscription: async (arg) => {
      yukseltIzle(arg);
      return { status: 'success' };
    },
    listePlanReference: () => listeRef,
  };
}

test('üç ödeme dolmadan yükseltmez (indirim sözü korunur)', async () => {
  let cagrildi = false;
  const sonuc = await aboneligiDegerlendir(
    ABONELIK,
    bagimliliklar({ odeme: 2, yukseltIzle: () => { cagrildi = true; } }),
  );
  assert.equal(sonuc.durum, 'erken');
  assert.equal(cagrildi, false, 'ikinci ödemede yükseltirse üçüncü çekim liste fiyatından olur');
});

test('üçüncü ödemeden sonra liste planına yükseltir', async () => {
  /* ⚠️ `mock.method` DEĞİL, sahte prisma'nın `__seed`i — test kurulumu gerçek
     bir bellek-içi prisma sağlıyor, sahte metot takmaya gerek yok ve
     `billingSubscription.update` mock'lanamıyor (model stub'da metot değil). */
  prisma.__reset();
  prisma.__seed('billingSubscription', [ABONELIK]);
  let gecen = null;
  const sonuc = await aboneligiDegerlendir(
    ABONELIK,
    bagimliliklar({ odeme: 3, yukseltIzle: (a) => { gecen = a; } }),
  );
  assert.equal(sonuc.durum, 'yukseltildi');
  assert.equal(gecen.subscriptionReferenceCode, 'ref-1');
  assert.equal(gecen.newPricingPlanReferenceCode, 'liste-ref');

  /* ⚠️ YEREL KAYIT DA GÜNCELLENMELİ: yoksa her gece turu aynı aboneliği
     yeniden yükseltmeye çalışır (iyzico ikinci çağrıda hata döner). */
  const kayit = await prisma.billingSubscription.findUnique({ where: { id: 'sub1' } });
  assert.equal(kayit.pricingPlanReferenceCode, 'liste-ref');
});

test('zaten liste planındaysa hiçbir şey yapmaz (idempotent)', async () => {
  let cagrildi = false;
  const sonuc = await aboneligiDegerlendir(
    { ...ABONELIK, pricingPlanReferenceCode: 'liste-ref' },
    bagimliliklar({ odeme: 9, yukseltIzle: () => { cagrildi = true; } }),
  );
  assert.equal(sonuc.durum, 'zaten-liste');
  assert.equal(cagrildi, false);
});

test('liste planı referansı tanımsızsa yükseltmez ve sebebini söyler', async () => {
  /* ⚠️ Sessizce geçerse abonelik üçüncü ayda ölür ve kimse fark etmez. */
  const sonuc = await aboneligiDegerlendir(ABONELIK, bagimliliklar({ odeme: 5, listeRef: null }));
  assert.equal(sonuc.durum, 'atlandi');
  assert.match(sonuc.sebep, /liste planı referansı tanımsız/);
});

test('bilinmeyen paket kimliği yükseltmeyi tetiklemez', async () => {
  const sonuc = await aboneligiDegerlendir(
    { ...ABONELIK, packageId: 'olmayan-paket' },
    bagimliliklar({ odeme: 5 }),
  );
  assert.equal(sonuc.durum, 'atlandi');
  assert.match(sonuc.sebep, /bilinmeyen paket/);
});

test('ödeme sayacı iki alan adını da tanır, bilinmeyen biçimde 0 döner', () => {
  assert.equal(basariliOdemeSayisi({ data: { orders: [{ orderStatus: 'SUCCESS' }] } }), 1);
  assert.equal(
    basariliOdemeSayisi({ data: { subscriptionOrders: [{ status: 'SUCCESS' }, { status: 'FAILURE' }] } }),
    1,
    'başarısız çekim sayılmamalı',
  );
  /* ⚠️ Bilinmeyen biçimde 0 dönmek yükseltmeyi ERTELER — güvenli taraf.
     Yüksek sayı dönseydi indirim dönemi biterden yükseltip sözü bozardık. */
  assert.equal(basariliOdemeSayisi({}), 0);
  assert.equal(basariliOdemeSayisi({ data: { orders: 'bozuk' } }), 0);
});
