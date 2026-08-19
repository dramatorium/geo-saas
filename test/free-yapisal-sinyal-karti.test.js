/**
 * Yapısal Sinyal kartı FREE'de gizli.
 *
 * ⚠️⚠️ NEDEN. Kartın iki satırı da ücretsiz kademede KAPALI olan şeyleri
 *    anlatıyordu: katalogda FREE `injector: false` ve `boostRuns: 0`. Yani
 *    ücretsiz kullanıcı, yapamayacağı iki işin durumunu ("Injector kanalı",
 *    "Son boost verdict'i") ve kullanamayacağı bir ekrana götüren bir düğmeyi
 *    ("Boost geçmişini aç") görüyordu. Kullanıcı ekran görüntüsüyle bildirdi.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { panelKodu, fonksiyonKaynagi, calistir } from './helpers/panelKaynak.js';
import { getPlanLimits } from '../config/plans.js';

const KOD = panelKodu();

test('⚠️⚠️ kapının DAYANAĞI: FREE gerçekten injector ve boost yapamıyor', () => {
  /* Kapı bir varsayıma değil katalogun kendisine dayanmalı. Bu ikisi bir gün
     FREE'ye açılırsa kart da geri gelmeli ve bu test onu söyler. */
  const free = getPlanLimits('FREE');
  assert.equal(free.injector, false, 'FREE injector kullanabiliyor: kartı gizlemek artık yanlış');
  assert.equal(free.boostRuns, 0, 'FREE boost çalıştırabiliyor: kartı gizlemek artık yanlış');
  const pro = getPlanLimits('PRO');
  assert.equal(pro.injector, true);
  assert.ok(pro.boostRuns > 0);
});

/** `ucretsizPlanMi`yi gerçek kaynaktan çalıştırır. */
const ucretsizPlanMi = calistir('function ucretsizPlanMi(me)');

test('⚠️⚠️ plan OKUNAMAYINCA kapı KAPANMIYOR (ödeyen müşteriyi cezalandırma)', () => {
  /* İki hatanın bedeli asimetrik: ödeyen müşteriye satın aldığı yüzeyi
     göstermemek gerçek zarar ve destek çağrısı üretir; ücretsiz kullanıcının
     geçici bir veri arızasında kullanamayacağı bir kartı görmesi yalnız
     gürültü. Bu yüzden yalnız KESİN `FREE` görünce true. */
  for (const veri of [null, undefined, {}, { user: {} }, { user: { workspace: {} } }, { workspace: { plan: null } }]) {
    assert.equal(ucretsizPlanMi(veri), false, `plan bilinmiyorken kapı kapandı: ${JSON.stringify(veri)}`);
  }
});

test('FREE kesin olarak tanınıyor, ücretli kademeler tanınmıyor', () => {
  assert.equal(ucretsizPlanMi({ user: { workspace: { plan: 'FREE' } } }), true);
  assert.equal(ucretsizPlanMi({ user: { workspace: { plan: 'free' } } }), true, 'küçük harf FREE tanınmıyor');
  assert.equal(ucretsizPlanMi({ workspace: { plan: 'FREE' } }), true, 'düz şekil tanınmıyor');
  for (const p of ['PRO', 'AGENCY']) {
    assert.equal(ucretsizPlanMi({ user: { workspace: { plan: p } } }), false, `${p} ücretsiz sayıldı`);
  }
});

test('⚠️⚠️ kart FREE`de GİZLENİYOR, ücretlide gösteriliyor', () => {
  /* `wireOverviewData` gerçek kaynaktan çıkarılmıyor (çok bağımlılığı var);
     bunun yerine kartı gizleyen BLOK aranıyor ve kapının erken dönüş yaptığı
     doğrulanıyor. Erken dönüş şart: altındaki boost-runs isteği de atlanmalı. */
  const govde = fonksiyonKaynagi('async function wireOverviewData()');
  const blok = govde.match(/const sigKart = byId\('sigCard'\);[\s\S]{0,400}?sigKart\.style\.display = '';/);
  assert.ok(blok, 'Yapısal Sinyal kartının FREE kapısı bulunamadı');
  assert.match(blok[0], /ucretsizPlanMi\(me\)/, 'kapı plan yardımcısını kullanmıyor');
  assert.match(blok[0], /style\.display = 'none'/, 'kart gizlenmiyor');
  assert.match(blok[0], /\breturn;/, 'erken dönüş yok: boost-runs isteği FREE`de de atılıyor');
});

test('⚠️ `hidden` DEĞİL `style.display` kullanılıyor', () => {
  /* Bu depoda `[hidden]`ın bir sınıf kuralıyla sessizce ezildiği ölçüldü
     (`.okami-onb .btn{display:inline-flex}`); panelin kendi kalıbı da
     `style.display='none'`. */
  const govde = fonksiyonKaynagi('async function wireOverviewData()');
  const blok = govde.match(/const sigKart = byId\('sigCard'\)[\s\S]{0,400}?sigKart\.style\.display = '';/)[0];
  assert.ok(!/sigKart\.hidden/.test(blok), '`hidden` kullanılmış; bir display kuralı onu sessizce ezebilir');
});

test('⚠️ kartın kimliği markup`ta VAR (yoksa kapı hiçbir şey gizlemez)', () => {
  assert.match(KOD, /<div class="card" id="sigCard">/, 'sigCard kimliği markup`tan düşmüş: kapı sessizce etkisiz kalır');
  /* Kapının gizlediği şey gerçekten bu kart mı: içindeki üç düğüm de aynı
     kartta olmalı. */
  const kart = KOD.match(/<div class="card" id="sigCard">[\s\S]*?<\/div>\s*<\/div>/);
  assert.ok(kart, 'sigCard kartının gövdesi ayrıştırılamadı');
  for (const id of ['sigBadge', 'sigInjector', 'sigVerdict', 'sigResult']) {
    assert.match(kart[0], new RegExp(`id="${id}"`), `${id} sigCard kartının içinde değil`);
  }
});
