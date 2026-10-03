/* ═══════════ KREDİ SİSTEMİ — OMURGA NÖBETÇİSİ ═══════════
 *
 * 2026-10-02 kullanıcı kararı: ölçüm, içerik taslağı ve iyileştirme çalışması
 * artık üç ayrı aylık kovadan değil TEK BİR kredi bakiyesinden yanıyor.
 *
 * ⚠️⚠️ BU SÜİTİN ASIL İŞİ "PARA SIZDIRMIYOR MU". Kredi bir ödeme birimi; iki
 *    yönde de kaçak mümkün:
 *      · müşteri aleyhine: düşülen kredi iş düşünce iade edilmezse ödediği
 *        şeyi alamaz;
 *      · bizim aleyhimize: iki paralel iş aynı son krediyi harcarsa ya da
 *        iade iki kez yazılırsa bedava iş çıkar.
 *    Aşağıdaki iddiaların çoğu bu iki sınıfı kolluyor.
 *
 * ⚠️ `fakePrisma` workspace varsayılanı BOL kredi veriyor (kredi sistemiyle
 *    ilgilenmeyen yüzlerce test için). Bu dosyadaki her test bakiyeyi AÇIKÇA
 *    yazıyor; varsayılana güvenen bir kredi testi hiçbir şey ölçmez.
 */
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  reserveUsage, consumeUsageReservation, releaseUsageReservation,
  getWorkspaceUsage, USAGE_OPERATIONS,
} from '../services/billing/usageService.js';
import {
  krediDus, krediIade, krediYukle, krediDurumu, krediMutabakati,
} from '../services/billing/krediCuzdani.js';
import {
  krediBasla, paketKredisiVer, aylikKredileriYenile, sonrakiYenileme, krediDonemAnahtari,
} from '../services/billing/krediYenileme.js';
import { KREDI_FIYATLARI, krediFiyati } from '../config/krediler.js';
import { getPlanLimits } from '../config/plans.js';

const WS = 'ws-kredi';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'Kredi W', plan: 'PRO', krediBakiyesi: 0 }]);
});

const bakiye = async () => (await prisma.workspace.findUnique({ where: { id: WS } })).krediBakiyesi;

/* ───────── katalog ───────── */

test('⚠️⚠️ kredi kataloğunun anahtarları `USAGE_OPERATIONS` ile BİREBİR', () => {
  /* `config/krediler.js` hiçbir şey import etmiyor (döngü kurmamak için) ve
     anahtarları düz dize yazıyor. Ayrışırsa rezervasyon fiyatsız kalır ve
     fail-closed davranışla iş HİÇ koşmaz; nöbetçi o sessiz kırılmayı önlüyor. */
  assert.deepEqual(
    Object.keys(KREDI_FIYATLARI).sort(),
    Object.values(USAGE_OPERATIONS).sort(),
    'kredi kataloğu ile iş türleri ayrışmış: fiyatı olmayan iş hiç koşamaz',
  );
});

test('⚠️ katalogda OLMAYAN iş türü bedava DEĞİL, reddediliyor (fail-closed)', () => {
  assert.equal(krediFiyati('YENI_BIR_IS'), null);
  assert.equal(krediFiyati(''), null);
  assert.equal(krediFiyati(undefined), null);
  /* Kurulum slotunun fiyatı 0 ve bu GEÇERLİ bir cevap, "tanımsız" değil. */
  assert.equal(krediFiyati(USAGE_OPERATIONS.ONBOARDING), 0);
});

/* ───────── cüzdan ───────── */

test('⚠️⚠️ bakiye DEFTERDEN türüyor (her hareket satır yazıyor)', async () => {
  await krediYukle({ workspaceId: WS, miktar: 100, tur: 'PAKET_YENILEME', aciklama: 'test' });
  await krediDus({ workspaceId: WS, miktar: 30, aciklama: 'ölçüm' });
  await krediIade({ workspaceId: WS, miktar: 10, aciklama: 'iade', reservationId: 'r-1' });
  const m = await krediMutabakati(WS);
  assert.equal(m.bakiye, 80);
  assert.equal(m.defter, 80, 'defter toplamı bakiyeyle tutmuyor: bakiye kara kutuya dönmüş');
  assert.ok(m.tutuyor);
});

test('⚠️⚠️ harcama NEGATİF yazılıyor (toplam düz SUM olsun)', async () => {
  await krediYukle({ workspaceId: WS, miktar: 50, tur: 'ELLE', aciklama: 'telafi' });
  await krediDus({ workspaceId: WS, miktar: 20, aciklama: 'ölçüm' });
  const satirlar = await prisma.krediHareketi.findMany({ where: { workspaceId: WS } });
  const harcama = satirlar.find((h) => h.tur === 'HARCAMA');
  assert.equal(harcama.miktar, -20, 'harcama pozitif yazılmış: defter toplamı bakiyeyi aşar');
  assert.equal(harcama.sonrakiBakiye, 30, 'hareketten sonraki bakiye yazılmıyor (denetim izi yok)');
});

test('⚠️⚠️ BAKİYE EKSİYE DÜŞMÜYOR: yetmeyen düşüm hiç yapılmıyor', async () => {
  await krediYukle({ workspaceId: WS, miktar: 5, tur: 'ELLE', aciklama: 'az' });
  const sonuc = await krediDus({ workspaceId: WS, miktar: 10, aciklama: 'ölçüm' });
  assert.equal(sonuc, null, 'yetmeyen düşüm null dönmeli (hata değil, kota cevabı)');
  assert.equal(await bakiye(), 5, 'bakiye değişmiş: koşullu güncelleme çalışmıyor');
  const satirlar = await prisma.krediHareketi.findMany({ where: { workspaceId: WS } });
  assert.equal(satirlar.filter((h) => h.tur === 'HARCAMA').length, 0, 'yapılmayan düşüm deftere yazılmış');
});

test('⚠️⚠️ ÇİFT İADE KORUMASI: aynı rezervasyon iki kez iade edilemiyor', async () => {
  await krediYukle({ workspaceId: WS, miktar: 100, tur: 'ELLE', aciklama: 'dolgu' });
  await krediIade({ workspaceId: WS, miktar: 10, aciklama: 'iade', reservationId: 'r-9' });
  const ikinci = await krediIade({ workspaceId: WS, miktar: 10, aciklama: 'iade', reservationId: 'r-9' });
  assert.equal(ikinci.tekrar, true, 'ikinci iade yazıldı: bırakma yolu idempotent, her tekrar bedava kredi basardı');
  assert.equal(await bakiye(), 110);
});

/* ───────── rezervasyon zinciri ───────── */

test('⚠️⚠️ kredi REZERVE ANINDA düşüyor (iki paralel iş aynı krediyi harcayamasın)', async () => {
  await krediYukle({ workspaceId: WS, miktar: 10, tur: 'ELLE', aciklama: 'tek ölçümlük' });
  const ilk = await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.MANUAL_SCAN, reason: 'test' });
  assert.ok(ilk, 'ilk rezervasyon açılmalı');
  assert.equal(await bakiye(), 0, 'kredi iş bitince değil rezerve anında düşmeli');
  const ikinci = await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.MANUAL_SCAN, reason: 'test' });
  assert.equal(ikinci, null, 'ikinci iş aynı krediyi harcadı');
});

test('⚠️ rezervasyon kredi FİYATINI taşıyor (sayım hâlâ satır sayıyor)', async () => {
  await krediYukle({ workspaceId: WS, miktar: 50, tur: 'ELLE', aciklama: 'dolgu' });
  const r = await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.CONTENT_DRAFT, reason: 'test' });
  assert.equal(r.amount, krediFiyati(USAGE_OPERATIONS.CONTENT_DRAFT));
  await consumeUsageReservation(r.id);
  const usage = await getWorkspaceUsage(WS);
  /* ⚠️ `used` SATIR sayısı, kredi toplamı DEĞİL: ikisi karışırsa panelin
     "bu ay 12 üretim yaptın" dökümü krediyi sayar ve anlamsızlaşır. */
  assert.equal(usage.contentDrafts.used, 1, 'kullanım dökümü iş değil kredi sayıyor');
  assert.equal(usage.kredi.bakiye, 45);
});

test('⚠️⚠️ İŞ DÜŞERSE KREDİ GERİ VERİLİYOR (müşteri koşmayan işe ödemiyor)', async () => {
  await krediYukle({ workspaceId: WS, miktar: 20, tur: 'ELLE', aciklama: 'dolgu' });
  const r = await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.BOOST_RUN, reason: 'test' });
  assert.equal(await bakiye(), 17);
  await releaseUsageReservation(r.id, 'job-failed');
  assert.equal(await bakiye(), 20, 'iş düştü ama kredi iade edilmedi');
});

test('⚠️⚠️ TÜKETİLEN iş iade EDİLMİYOR (teslim edilen iş bedavaya dönmesin)', async () => {
  await krediYukle({ workspaceId: WS, miktar: 20, tur: 'ELLE', aciklama: 'dolgu' });
  const r = await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.BOOST_RUN, reason: 'test' });
  await consumeUsageReservation(r.id);
  await releaseUsageReservation(r.id, 'geç gelen bırakma');
  assert.equal(await bakiye(), 17, 'tüketilmiş iş iade edildi: teslim edilen üretim bedavaya döndü');
});

test('⚠️ bırakma TEKRAR çağrılsa da kredi bir kez iade ediliyor', async () => {
  await krediYukle({ workspaceId: WS, miktar: 20, tur: 'ELLE', aciklama: 'dolgu' });
  const r = await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.BOOST_RUN, reason: 'test' });
  await releaseUsageReservation(r.id, 'job-failed');
  await releaseUsageReservation(r.id, 'job-failed');
  assert.equal(await bakiye(), 20, 'ikinci bırakma bir kez daha kredi yazdı');
});

test('⚠️⚠️ KURULUM SLOTU KREDİ YAKMIYOR (ücretsiz hesap kurulumu tamamlayabilsin)', async () => {
  /* ÖLÇÜLMÜŞ KUSUR: kurulum 10 kredi yazıyordu ve ücretsiz kademenin 15
     kredisi kurulum (10) + ilk ölçüm (10) için yetmiyordu, yani yeni kullanıcı
     kaydolduğu gün kurulumu tamamlayamıyordu. */
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'FREE', krediBakiyesi: 15 } });
  const slot = await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.ONBOARDING, reason: 'kurulum' });
  assert.ok(slot, 'site slotu açılmadı');
  assert.equal(await bakiye(), 15, 'kurulum slotu kredi yaktı');
  const olcum = await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.MANUAL_SCAN, reason: 'ilk ölçüm' });
  assert.ok(olcum, 'kurulumdan sonra ilk ölçüm açılamadı: ücretsiz kademe çalışmıyor');
  assert.equal(await bakiye(), 5);
});

test('⚠️ fiyatı 0 olan iş deftere satır YAZMIYOR (döküm şişmesin)', async () => {
  await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.ONBOARDING, reason: 'kurulum' });
  const satirlar = await prisma.krediHareketi.findMany({ where: { workspaceId: WS } });
  assert.equal(satirlar.length, 0, 'sıfırlık hareket deftere yazıldı');
});

/* ───────── yükleme ve yenileme ───────── */

/* ⚠️⚠️ KARAR DEĞİŞTİ (2026-10-03 kullanıcı: "ücretsizde ayda 1 yenilensin").
   Bu test önce TERSİNİ ölçüyordu: ücretsiz kademe ömür boyu kredi alıyor ve
   `krediYenilemeAt` YAZILMIYOR. Gerekçe "her ay yeni ölçüm hakkı kazanan
   ücretsiz hesap mıknatıs olmaktan çıkıp bir aboneliğe döner" idi; karar
   bilerek değiştirildi, bedelinin ölçümü `config/plans.js` FREE bloğunda. */
test('⚠️⚠️ ÜCRETSİZ KADEME AYLIK kredi alıyor ve yenileme tarihi kuruluyor', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'FREE' } });
  await krediBasla(WS, { plan: 'FREE' });
  const ws = await prisma.workspace.findUnique({ where: { id: WS } });
  assert.equal(ws.krediBakiyesi, getPlanLimits('FREE').aylikKredi);
  assert.ok(ws.krediYenilemeAt instanceof Date,
    'ücretsiz kademeye yenileme tarihi yazılmadı: kredi ay başında gelmez');
});

test('⚠️ açılış kredisi AYNI DÖNEMDE İKİNCİ KEZ yüklenmiyor (tekrar güvenli)', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'FREE' } });
  await krediBasla(WS, { plan: 'FREE' });
  await krediBasla(WS, { plan: 'FREE' });
  assert.equal(await bakiye(), getPlanLimits('FREE').aylikKredi, 'ikinci çağrı kredi bastı');
});

test('⚠️⚠️ ÜCRETSİZ HESAP AYLIK YENİLEMEDE GÖRÜNÜYOR', async () => {
  /* Yenileyici önce ücretsiz hesapları HİÇ görmüyordu (`krediYenilemeAt` boş
     kalıyordu). Karar değişince bu satır o yolu kolluyor: ücretsiz hesap
     dönemi gelince gerçekten yeniden yükleniyor mu. */
  const dun = new Date(Date.now() - 86_400_000);
  prisma.__seed('workspace', [
    { id: 'ws-ucretsiz', name: 'Ücretsiz', plan: 'FREE', krediBakiyesi: 2, krediYenilemeAt: dun },
  ]);
  const sonuc = await aylikKredileriYenile();
  assert.equal(sonuc.yuklenen, 1, 'ücretsiz hesap yenilenmedi');
  assert.equal(
    (await prisma.workspace.findUnique({ where: { id: 'ws-ucretsiz' } })).krediBakiyesi,
    2 + getPlanLimits('FREE').aylikKredi,
  );
});

test('ödeme alınınca paketin kredisi yükleniyor ve yenileme kuruluyor', async () => {
  await paketKredisiVer(WS, { plan: 'PRO', packageId: 'baslangic-paketi', ayAdedi: 1 });
  const ws = await prisma.workspace.findUnique({ where: { id: WS } });
  assert.equal(ws.krediBakiyesi, 150);
  assert.ok(ws.krediYenilemeAt instanceof Date, 'aylık yenileme kurulmadı');
});

test('⚠️ TEK ÇEKİMDE kredi PEŞİN veriliyor, yenileme kurulmuyor', async () => {
  /* Tek çekimde ay başlarını yürütecek bir sinyal yok (sağlayıcı bir daha
     aramıyor); ay ay vermek müşterinin ödediği krediyi alamaması demekti. */
  await paketKredisiVer(WS, { plan: 'PRO', packageId: 'baslangic-paketi', ayAdedi: 12 });
  const ws = await prisma.workspace.findUnique({ where: { id: WS } });
  assert.equal(ws.krediBakiyesi, 150 * 12);
  assert.equal(ws.krediYenilemeAt, null, 'tek çekime aylık yenileme kurulmuş: kredi iki kez verilir');
});

test('⚠️⚠️ AYLIK YENİLEME: dönemi gelen yükleniyor, TARİHSİZ satır görünmüyor', async () => {
  const dun = new Date(Date.now() - 86_400_000);
  prisma.__seed('workspace', [
    { id: 'ws-abone', name: 'Abone', plan: 'PRO', planPackageId: 'baslangic-paketi', krediBakiyesi: 10, krediYenilemeAt: dun },
    /* ⚠️ TARİHİ OLMAYAN hesap: yenileyici yalnız `krediYenilemeAt` dolu
       satırları görüyor. Ücretsiz kademe artık aylık (2026-10-03) ama tarih
       YAZILMAMIŞSA yine dokunulmuyor; bu satır o kapıyı ölçüyor. */
    { id: 'ws-tarihsiz', name: 'Tarihsiz', plan: 'FREE', krediBakiyesi: 3, krediYenilemeAt: null },
  ]);
  const sonuc = await aylikKredileriYenile();
  assert.equal(sonuc.yuklenen, 1);
  assert.equal((await prisma.workspace.findUnique({ where: { id: 'ws-abone' } })).krediBakiyesi, 160);
  assert.equal(
    (await prisma.workspace.findUnique({ where: { id: 'ws-tarihsiz' } })).krediBakiyesi, 3,
    'yenileme tarihi olmayan satıra dokunuldu: yenileyicinin kapısı delinmiş',
  );
});

test('⚠️ AYNI DÖNEMDE İKİNCİ YENİLEME YOK (nöbet günde birkaç kez koşabilir)', async () => {
  const dun = new Date(Date.now() - 86_400_000);
  prisma.__seed('workspace', [
    { id: 'ws-a', name: 'A', plan: 'PRO', planPackageId: 'baslangic-paketi', krediBakiyesi: 0, krediYenilemeAt: dun },
  ]);
  await aylikKredileriYenile();
  await prisma.workspace.update({ where: { id: 'ws-a' }, data: { krediYenilemeAt: dun } });
  await aylikKredileriYenile();
  assert.equal(
    (await prisma.workspace.findUnique({ where: { id: 'ws-a' } })).krediBakiyesi, 150,
    'aynı dönemde ikinci kez kredi yüklendi',
  );
});

test('⚠️ BİRİKME TAVANI: iki aylık krediden fazlası varsa yükleme yapılmıyor', async () => {
  const dun = new Date(Date.now() - 86_400_000);
  prisma.__seed('workspace', [
    { id: 'ws-dolu', name: 'Dolu', plan: 'PRO', planPackageId: 'baslangic-paketi', krediBakiyesi: 300, krediYenilemeAt: dun },
  ]);
  const sonuc = await aylikKredileriYenile();
  assert.equal(sonuc.yuklenen, 0);
  const ws = await prisma.workspace.findUnique({ where: { id: 'ws-dolu' } });
  assert.equal(ws.krediBakiyesi, 300, 'tavan üstü yükleme yapıldı');
  assert.ok(ws.krediYenilemeAt > dun, 'tarih ilerletilmedi: her gün yeniden denenir');
});

test('⚠️ AY TAŞMASI KIRPILIYOR (31 Oca + 1 ay = 28/29 Şub, 3 Mar değil)', () => {
  const ocak31 = new Date(Date.UTC(2026, 0, 31, 12));
  const sonraki = sonrakiYenileme(ocak31);
  assert.equal(sonraki.getMonth(), 1, 'mart ayına sarmış: müşteri bir ayın kredisini atlar');
});

test('dönem anahtarı YYYY-AA biçiminde (defterdeki tekrar izi)', () => {
  assert.match(krediDonemAnahtari(new Date(Date.UTC(2026, 9, 2))), /^2026-10$/);
});

/* ───────── panel sözleşmesi ───────── */

test('kullanım yanıtı kredi bakiyesini ve hareketleri taşıyor', async () => {
  await krediYukle({ workspaceId: WS, miktar: 60, tur: 'PAKET_YENILEME', aciklama: 'paket [2026-10]' });
  await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.MANUAL_SCAN, reason: 'test' });
  const usage = await getWorkspaceUsage(WS);
  assert.equal(usage.kredi.bakiye, 50);
  assert.ok(Array.isArray(usage.kredi.hareketler), 'hareket dökümü yok: "kredim nereye gitti" cevapsız');
  assert.equal(usage.kredi.otomatikAlim.acik, false, 'otomatik alım varsayılan AÇIK: izinsiz çekim riski');
  /* Kredi kapılı işlerde `limit` artık anlamlı bir sayı değil; panel ham
     basmasın diye yanıt bunu kendisi söylüyor. */
  assert.equal(usage.manualScans.kapiKredide, true);
});

test('cüzdan özeti son hareketleri YENİDEN ESKİYE veriyor', async () => {
  await krediYukle({ workspaceId: WS, miktar: 10, tur: 'ELLE', aciklama: 'birinci' });
  await krediYukle({ workspaceId: WS, miktar: 10, tur: 'ELLE', aciklama: 'ikinci' });
  const d = await krediDurumu(WS);
  assert.equal(d.hareketler[0].aciklama, 'ikinci', 'sıralama eski->yeni: panel en son hareketi en altta gösterir');
});
