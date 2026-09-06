/**
 * AJAN SÖZLEŞMESİ nöbetçileri (Faz 1 · katalog C).
 *
 * ⚠️⚠️ ASIL İDDİA: ŞEMA SÜS DEĞİL. Manifestin beyan ettiği girdi/çıktı şekli
 *    GERÇEKTEN doğrulanıyor: uymayan girdi koşumu hiç başlatmıyor (para
 *    yakmadan), uymayan çıktı koşumu DEGRADED yapıyor. Beyan edilip
 *    denetlenmeyen bir şema, olmayan bir güvence verir.
 *
 * ⚠️⚠️ TANINMAYAN KURAL SESSİZCE YOK SAYILMIYOR. `pattern` ya da `oneOf` yazan
 *    biri doğrulama olduğunu sanır; oysa bu küçük dil onları bilmiyor. Bilmediği
 *    bir kuralı görünce HATA veriyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { semaDogrula, semayiDogrula, TIPLER } from '../services/agents/sema.js';
import {
  AJANLAR, manifestDogrula, TETIKLEYICILER, VERI_KAPSAMLARI, SAGLAYICILAR,
} from '../services/agents/manifest.js';
import { ajaniKosur, DURUMLAR } from '../services/agents/kosum.js';
import prisma from '../services/db/prisma.js';

/* ───────────────── şema dilinin kendisi ───────────────── */

test('⚠️⚠️ TANINMAYAN KURAL REDDEDİLİYOR (sessizce yok sayılmıyor)', () => {
  assert.throws(() => semayiDogrula({ a: { tur: 'metin', pattern: '^x' } }), /bilinmeyen kural "pattern"/);
  assert.throws(() => semayiDogrula({ a: { tur: 'metin', oneOf: [] } }), /bilinmeyen kural "oneOf"/);
  assert.throws(() => semayiDogrula({ a: { tur: 'string' } }), /bilinmeyen tip "string"/);
});

test('⚠️ BEYAZ LİSTE: şemada olmayan alan girdide de olamaz', () => {
  const sema = { ad: { tur: 'metin', zorunlu: true } };
  const r = semaDogrula(sema, { ad: 'x', gizliAlan: 'sizinti' });
  assert.equal(r.gecerli, false);
  assert.ok(r.hatalar.some((h) => h.includes('gizliAlan')), 'fazladan alan sessizce geçti');
});

test('tip, zorunluluk, sınır ve seçenek kuralları çalışıyor', () => {
  const sema = {
    ad: { tur: 'metin', zorunlu: true, enAz: 2, enFazla: 5 },
    adet: { tur: 'tamsayi', enAz: 0 },
    mod: { tur: 'metin', secenekler: ['a', 'b'] },
    liste: { tur: 'dizi', eleman: 'metin' },
  };
  assert.equal(semaDogrula(sema, { ad: 'abc', adet: 3, mod: 'a', liste: ['x'] }).gecerli, true);
  assert.match(semaDogrula(sema, {}).hatalar[0], /zorunlu/);
  assert.match(semaDogrula(sema, { ad: 'a' }).hatalar[0], /en az 2/);
  assert.match(semaDogrula(sema, { ad: 'abcdef' }).hatalar[0], /en fazla 5/);
  assert.match(semaDogrula(sema, { ad: 'abc', adet: 1.5 }).hatalar[0], /tamsayi bekleniyordu/);
  assert.match(semaDogrula(sema, { ad: 'abc', mod: 'z' }).hatalar[0], /izinli değerler/);
  assert.match(semaDogrula(sema, { ad: 'abc', liste: ['x', 2] }).hatalar[0], /liste\[1\]/);
});

test('⚠️ tip listesi donuk ve tamamı uygulanıyor', () => {
  assert.throws(() => { TIPLER.push('yeni'); }, TypeError);
  for (const tur of TIPLER) {
    assert.doesNotThrow(() => semayiDogrula({ a: { tur } }), `${tur} şemada kabul edilmiyor`);
  }
});

/* ───────────────── manifest sözleşmesi ───────────────── */

test('⚠️⚠️ HER AJAN GİRDİ VE ÇIKTI ŞEMASI BEYAN EDİYOR', () => {
  for (const [ad, m] of Object.entries(AJANLAR)) {
    assert.ok(m.girdiSemasi && Object.keys(m.girdiSemasi).length, `${ad}: girdi şeması yok`);
    assert.ok(m.ciktiSemasi, `${ad}: çıktı şeması yok`);
    assert.doesNotThrow(() => semayiDogrula(m.girdiSemasi), `${ad}: girdi şeması bozuk`);
    assert.doesNotThrow(() => semayiDogrula(m.ciktiSemasi), `${ad}: çıktı şeması bozuk`);
  }
});

test('⚠️ tetikleyici, veri kapsamı ve sağlayıcı beyanları listeden', () => {
  for (const [ad, m] of Object.entries(AJANLAR)) {
    assert.ok(m.tetikleyiciler.length, `${ad}: hiç tetikleyici yok (çalıştırılamaz ajan)`);
    for (const tg of m.tetikleyiciler) assert.ok(TETIKLEYICILER.includes(tg), `${ad}: ${tg}`);
    for (const vk of m.veriKapsami) assert.ok(VERI_KAPSAMLARI.includes(vk), `${ad}: ${vk}`);
    const s = m.saglayiciPolitikasi.birincil;
    if (s) assert.ok(SAGLAYICILAR.includes(s), `${ad}: bilinmeyen sağlayıcı ${s}`);
  }
});

test('⚠️⚠️ SAĞLAYICI BEYANI İLE ARAÇ LİSTESİ AYRIŞAMAZ', () => {
  /* Beyan ile gerçek ayrışırsa, manifest okunarak alınan maliyet kararı yanlış
     olur: "bu ajan LLM çağırmıyor" diye bütçesiz bırakılır ama çağırır. */
  const m = AJANLAR['sss-tazeleme'];
  assert.throws(
    () => manifestDogrula({ ...m, saglayiciPolitikasi: { birincil: null, yedek: [] } }),
    /birincil sağlayıcı yok/
  );
  assert.throws(
    () => manifestDogrula({ ...m, izinliAraclar: ['tenant.oku'], saglayiciPolitikasi: { birincil: 'gemini', yedek: [] } }),
    /llm.uret aracı yok/
  );
});

test('⚠️ YENİDEN DENEME SAYISI GEREKÇESİZ OLAMAZ', () => {
  /* "Neden 0" ya da "neden 2" manifestte yazmazsa, bir sonraki kişi sayıyı
     sebepsiz büyütür ve fatura katlanır. */
  const m = AJANLAR['sss-tazeleme'];
  assert.throws(() => manifestDogrula({ ...m, yenidenDeneme: { enFazla: 1 } }), /gerekce yazılmalı/);
  assert.throws(() => manifestDogrula({ ...m, yenidenDeneme: { enFazla: 9, gerekce: 'x' } }), /0-3 arası/);
});

/* ───────────────── şema gerçekten devrede ───────────────── */

test('⚠️⚠️ ŞEMAYA UYMAYAN GİRDİ KOŞUMU HİÇ BAŞLATMIYOR (para yakmadan)', async () => {
  prisma.__reset();
  let calisti = false;
  await assert.rejects(
    () => ajaniKosur('sss-tazeleme', { girdi: { yanlisAlan: 1 }, calistir: () => { calisti = true; } }),
    /girdi şemaya uymuyor/
  );
  assert.equal(calisti, false, 'bozuk girdiyle iş çalıştı (para yandı)');
  assert.equal((await prisma.agentRun.findMany({})).length, 0, 'sözleşme hatası koşum geçmişini kirletti');
});

test('⚠️⚠️ ŞEMAYA UYMAYAN ÇIKTI "TAMAM" DEĞİL DEGRADED', async () => {
  /* İş çalıştı ve para harcandı, yani FAILED değil; ama beyan ettiği şekle
     uymayan bir çıktıya güvenip karar veremeyiz. */
  prisma.__reset();
  const r = await ajaniKosur('sss-tazeleme', {
    tenantId: 't1',
    calistir: () => ({ sssSayisi: 'iki tane' }),
  });
  assert.equal(r.durum, DURUMLAR.DEGRADED);
  assert.ok(r.ciktiHatalari.some((h) => h.includes('sssSayisi')), 'çıktı hatası bildirilmedi');
  const [k] = await prisma.agentRun.findMany({});
  assert.equal(k.hataKodu, 'AGENT_OUTPUT_SCHEMA');
});

test('sözleşmeye uyan koşum COMPLETED', async () => {
  prisma.__reset();
  const r = await ajaniKosur('sss-tazeleme', {
    tenantId: 't1',
    calistir: () => ({ sssSayisi: 4, degisti: true }),
  });
  assert.equal(r.durum, DURUMLAR.COMPLETED);
  assert.deepEqual(r.ciktiHatalari, []);
});

test('⚠️⚠️ DEGRADE İŞARETLİ HATA FAILED DEĞİL DEGRADED', async () => {
  /* Kısmi/ölçülemeyen sonucu FAILED saymak, gerçek arızaları (DLQ, SLO,
     öz-onarım ardışık-ret sayacı) sahte alarmla boğardı. */
  prisma.__reset();
  const r = await ajaniKosur('sss-tazeleme', {
    tenantId: 't1',
    calistir: () => { const e = new Error('ölçemedik'); e.degrade = true; throw e; },
  });
  assert.equal(r.durum, DURUMLAR.DEGRADED);

  prisma.__reset();
  const f = await ajaniKosur('sss-tazeleme', {
    tenantId: 't1',
    calistir: () => { throw new Error('gerçek arıza'); },
  });
  assert.equal(f.durum, DURUMLAR.FAILED, 'işaretsiz hata degrade sayıldı');
});

test('⚠️⚠️ ajanın gördüğü girdi = { tenantId, workspaceId, ...girdi }', async () => {
  /* ⚠️⚠️ `workspaceId` 09-06'ya kadar BU NESNEDE YOKTU ve kademeli açılış
     bunun yüzünden üretimde hiç açılmıyordu: iş `bayrakAcik(..., null)`
     çağırıyor ve yüzde ne olursa olsun `false` dönüyordu. Sessiz bir arıza,
     çünkü hata üretmiyor, yalnız "BAYRAK_KAPALI" yazıyordu. */
  prisma.__reset();
  let gorulen = null;
  await ajaniKosur('sss-tazeleme', {
    tenantId: 't1',
    workspaceId: 'ws1',
    calistir: ({ girdi }) => { gorulen = girdi; return { sssSayisi: 0 }; },
  });
  assert.deepEqual(gorulen, { tenantId: 't1', workspaceId: 'ws1' });
});

test('⚠️⚠️ `workspaceId` ALANI HER ZAMAN VAR, `null` İKEN BİLE', async () => {
  /* Yalnız doluyken koymak, testte (workspaceId yok) geçen ama üretimde
     (workspaceId dolu) şema beyaz listesine takılan bir ajan üretirdi:
     kırılmanın en kötü biçimi, çünkü yalnız canlıda ortaya çıkar. */
  prisma.__reset();
  let gorulen = null;
  await ajaniKosur('sss-tazeleme', {
    tenantId: 't1',
    calistir: ({ girdi }) => { gorulen = girdi; return { sssSayisi: 0 }; },
  });
  assert.ok('workspaceId' in gorulen, '`workspaceId` alanı hiç konmamış');
  assert.equal(gorulen.workspaceId, null);
});

test('⚠️⚠️ HER MANİFEST `workspaceId`Yİ GİRDİ ŞEMASINDA BEYAN EDİYOR', async () => {
  /* Şema beyaz listesi bilinmeyen alanı reddediyor; beyan etmeyen bir manifest
     ÇALIŞMAZ hâle gelirdi ve bunu ancak o ajan koşturulduğunda görürdük. */
  const { AJANLAR } = await import('../services/agents/manifest.js');
  const adlar = Object.keys(AJANLAR);
  assert.ok(adlar.length >= 3, `manifest bulunamadı (${adlar.length}); nöbetçi boşa dönüyor`);
  for (const ad of adlar) {
    assert.ok(AJANLAR[ad].girdiSemasi?.workspaceId,
      `${ad}: girdi şemasında \`workspaceId\` beyan edilmemiş`);
  }
});

/* ───────────────── komuta merkezi: eksik kartlar (katalog B) ───────────────── */

test('⚠️⚠️ BAĞLANTI SAĞLIĞI: "kontrol edilmedi" YEŞİL DEĞİL', async () => {
  /* Bilinmeyeni sağlıklı saymak, kopuk bir bağlantıyı çalışıyor göstermek ve
     kullanıcının bunu ilk yayın denemesinde öğrenmesi demek. */
  const { entegrasyonSagligi, SAGLIK_TAZELIK_SAAT } = await import('../services/agents/komutaOzeti.js');
  const simdi = Date.now();
  const adlar = new Map([['t1', 'Lagant']]);

  const hicKontrol = entegrasyonSagligi([{ id: 'i1', tenantId: 't1', connectorType: 'WORDPRESS', status: 'ACTIVE' }], adlar, simdi);
  assert.equal(hicKontrol[0].durum, 'BILINMIYOR', 'hiç kontrol edilmemiş bağlantı sağlıklı sayıldı');

  const saglikli = entegrasyonSagligi([{
    id: 'i2', tenantId: 't1', connectorType: 'WORDPRESS', status: 'ACTIVE',
    lastHealth: { ok: true, checkedAt: new Date(simdi - 3600 * 1000).toISOString() },
  }], adlar, simdi);
  assert.equal(saglikli[0].durum, 'SAGLIKLI');
  assert.equal(saglikli[0].bayat, false);

  const bayat = entegrasyonSagligi([{
    id: 'i3', tenantId: 't1', connectorType: 'EDGE', status: 'ACTIVE',
    lastHealth: { ok: true, checkedAt: new Date(simdi - (SAGLIK_TAZELIK_SAAT + 1) * 3600 * 1000).toISOString() },
  }], adlar, simdi);
  assert.equal(bayat[0].durum, 'BILINMIYOR', 'bayat sağlık kaydı hâlâ yeşil gösteriliyor');
  assert.equal(bayat[0].bayat, true, 'bayatlık kullanıcıya söylenmiyor');
});

test('⚠️ iptal ve pasif bağlantı ayrı gösteriliyor', async () => {
  const { entegrasyonSagligi } = await import('../services/agents/komutaOzeti.js');
  const simdi = Date.now();
  const taze = { ok: true, checkedAt: new Date(simdi).toISOString() };
  const r = entegrasyonSagligi([
    { id: 'a', tenantId: 't1', connectorType: 'WORDPRESS', status: 'ACTIVE', revokedAt: new Date(), lastHealth: taze },
    { id: 'b', tenantId: 't1', connectorType: 'EDGE', status: 'SUSPENDED', lastHealth: taze },
  ], new Map(), simdi);
  assert.equal(r[0].durum, 'IPTAL', 'iptal edilmiş bağlantı sağlıklı görünüyor');
  assert.equal(r[1].durum, 'PASIF');
});

test('⚠️⚠️ SAATİ BEKLEYEN İŞ, KARAR BEKLEYENLE KARIŞMIYOR', async () => {
  /* Tek listede göstermek, kullanıcıya yapacak işi varmış gibi gösterirdi. */
  const { komutaOzeti } = await import('../services/agents/komutaOzeti.js');
  const { onayTalebiAc } = await import('../services/agents/onay.js');
  prisma.__reset();
  await prisma.workspace.create({ data: { id: 'w1', name: 'T' } });

  await onayTalebiAc({ ajanAdi: 'a', ajanSurumu: 1, workspaceId: 'w1', ozet: 'karar bekliyor' });
  const planli = await onayTalebiAc({
    ajanAdi: 'b', ajanSurumu: 1, workspaceId: 'w1', ozet: 'saati bekliyor',
    planlananAn: new Date(Date.now() + 3600 * 1000),
  });
  await prisma.ajanOnayi.update({ where: { id: planli.id }, data: { durum: 'ONAYLANDI' } });

  const o = await komutaOzeti({ workspaceId: 'w1' });
  assert.equal(o.bekleyenOnaylar.length, 1, 'onaylanmış iş hâlâ karar kuyruğunda');
  assert.equal(o.bekleyenOnaylar[0].ozet, 'karar bekliyor');
  assert.equal(o.planlananIsler.length, 1);
  assert.equal(o.planlananIsler[0].ozet, 'saati bekliyor');
});

test('⚠️⚠️ BAŞKA ÇALIŞMA ALANININ BAĞLANTISI KOMUTA EKRANINA GELMİYOR', async () => {
  const { komutaOzeti } = await import('../services/agents/komutaOzeti.js');
  /* ⚠️ BU TESTİ MUTASYON ZORLADI: ilk yazımda `w1`in HİÇ kiracısı yoktu, o
     yüzden sorgu kısa devre olup boş dizi dönüyordu ve kapsam süzgecini silen
     mutasyon yeşil kalıyordu. Sızıntının görülebilmesi için her iki çalışma
     alanının da bağlantısı olmalı. */
  prisma.__reset();
  await prisma.workspace.create({ data: { id: 'w1', name: 'Benim' } });
  await prisma.workspace.create({ data: { id: 'w2', name: 'Baska' } });
  await prisma.tenant.create({ data: { id: 't1', workspaceId: 'w1', name: 'Benimki', url: 'https://a.com', industryKeywords: [] } });
  await prisma.tenant.create({ data: { id: 't2', workspaceId: 'w2', name: 'Onunki', url: 'https://x.com', industryKeywords: [] } });
  await prisma.connectorInstallation.create({
    data: { tenantId: 't1', connectorType: 'WORDPRESS', secretHash: 'h0', secretEnc: 'e0', status: 'ACTIVE' },
  });
  await prisma.connectorInstallation.create({
    data: { tenantId: 't2', connectorType: 'WORDPRESS', secretHash: 'h1', secretEnc: 'e1', status: 'ACTIVE' },
  });

  const o = await komutaOzeti({ workspaceId: 'w1' });
  assert.equal(o.entegrasyonlar.length, 1, 'kendi bağlantısı görünmüyor ya da çapraz sızıntı var');
  assert.equal(o.entegrasyonlar[0].kiraci, 'Benimki', 'başka çalışma alanının bağlantısı sızdı');
});
