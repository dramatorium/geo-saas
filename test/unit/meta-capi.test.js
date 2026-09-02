/**
 * Meta Conversions API köprüsü: birim testleri.
 *
 * ⚠️ SAF FONKSİYONLAR AĞSIZ, GÖNDERİM ENJEKTE EDİLMİŞ `gonderFn` ile test
 *    ediliyor (`ga4-forward.test.js` ile aynı desen). Hiçbir test gerçek
 *    `graph.facebook.com` isteği açmıyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  OLAYLAR,
  ozetle,
  epostaNormalize,
  telefonNormalize,
  adNormalize,
  ulkeKoduNormalize,
  rizaVarMi,
  fbCerezleri,
  fbclidDenFbc,
  istemciIp,
  kullaniciVerisi,
  govdeKur,
  olayGonder,
  donusumKimligi,
} from '../../services/attribution/metaCapi.js';

const sha = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
const rizaCerezi = (reklam) => `okami_cerez=${encodeURIComponent(JSON.stringify({ v: 3, reklam, t: 'x' }))}`;

test('ozetle: sha256 hex; boş girdi null', () => {
  assert.equal(ozetle('abc'), sha('abc'));
  assert.equal(ozetle(''), null);
  assert.equal(ozetle('   '), null);
  assert.equal(ozetle(null), null);
  assert.equal(ozetle(undefined), null);
});

test('epostaNormalize: kırpar ve küçültür; @ yoksa boş', () => {
  assert.equal(epostaNormalize('  Ali@Example.COM '), 'ali@example.com');
  assert.equal(epostaNormalize('ali'), '');
  /* ⚠️ Gmail nokta/artı SADELEŞTİRİLMİYOR (gerekçe kaynakta): Meta'nın kendi
     hash'i de kullanıcının YAZDIĞI adresten üretiliyor; "akıllı" davranmak
     iki tarafta iki farklı hash üretip eşleşmeyi tamamen kaybettirir. */
  assert.equal(epostaNormalize('a.b+etiket@gmail.com'), 'a.b+etiket@gmail.com');
});

test('⚠️ telefonNormalize: TR numarası ülke kodu ALIR (yoksa hash hiç eşleşmez)', () => {
  /* Üç yazım da aynı hash'e düşmeli: form alanı serbest metin ve TR kullanıcısı
     numarayı bu üç biçimden biriyle yazıyor. Ülke kodu eklenmezse Meta'daki
     "905321234567" hash'iyle hiçbiri eşleşmez ve alan boşuna gönderilir. */
  assert.equal(telefonNormalize('0532 123 45 67'), '905321234567');
  assert.equal(telefonNormalize('+90 532 123 45 67'), '905321234567');
  assert.equal(telefonNormalize('532 123 45 67'), '905321234567');
  assert.equal(telefonNormalize('00905321234567'), '905321234567');
  assert.equal(telefonNormalize(''), '');
  /* ⚠️ YABANCI NUMARAYA +90 EKLENMEZ: yanlış ülke kodu eklemek hiç eklememekten
     kötü (numara başka bir kişiye eşleşir). */
  assert.equal(telefonNormalize('+44 7911 123456'), '447911123456');
});

test('adNormalize: küçük harf, noktalama ve boşluk düşer; Türkçe harf korunur', () => {
  assert.equal(adNormalize('  Ali-Rıza  '), 'alirıza');
  assert.equal(adNormalize("O'Brien"), 'obrien');
  assert.equal(adNormalize(''), '');
});

test('⚠️ ulkeKoduNormalize: tam ad ISO koduna çevrilir, tanınmayan BOŞ döner', () => {
  assert.equal(ulkeKoduNormalize('Türkiye'), 'tr');
  assert.equal(ulkeKoduNormalize('Turkey'), 'tr');
  assert.equal(ulkeKoduNormalize('TR'), 'tr');
  /* Ham "türkiye" gönderilseydi Meta'nın "tr" hash'iyle eşleşmezdi. */
  assert.equal(ulkeKoduNormalize('Freedonia'), '', 'Tanınmayan ülke boş dönmeli; yanlış kod göndermek daha kötü.');
});

test('⚠️⚠️ rizaVarMi: SUNUCU KANALI RIZAYA TABİ (tarayıcıdaki kapıyı sunucudan açma)', () => {
  assert.equal(rizaVarMi({ headers: { cookie: rizaCerezi(true) } }), true);
  assert.equal(rizaVarMi({ headers: { cookie: rizaCerezi(false) } }), false);
  assert.equal(rizaVarMi({ headers: {} }), false, 'Karar YOKKEN rıza VAR sayılamaz.');
  assert.equal(rizaVarMi({ headers: { cookie: 'okami_cerez=bozuk-json' } }), false);
  assert.equal(rizaVarMi(undefined), false);
  // cookie-parser bağlıysa nesne hâli de okunmalı
  assert.equal(rizaVarMi({ cookies: { okami_cerez: JSON.stringify({ v: 3, reklam: true }) } }), true);
  /* ⚠️ Sürüm KONTROL EDİLMİYOR, bilerek: sürüm atlaması sırasında "reklam:true"
     demiş kullanıcının iradesi ortadan kalkmıyor (gerekçe kaynakta). */
  assert.equal(
    rizaVarMi({ headers: { cookie: `okami_cerez=${encodeURIComponent(JSON.stringify({ v: 2, reklam: true }))}` } }),
    true,
  );
});

test('fbCerezleri: hem cookie-parser hem ham başlıktan okur', () => {
  assert.deepEqual(
    fbCerezleri({ cookies: { _fbp: 'fb.1.a.b', _fbc: 'fb.1.c.d' } }),
    { fbp: 'fb.1.a.b', fbc: 'fb.1.c.d' },
  );
  assert.deepEqual(
    fbCerezleri({ headers: { cookie: 'x=1; _fbp=fb.1.a.b; y=2' } }),
    { fbp: 'fb.1.a.b', fbc: null },
  );
  assert.deepEqual(fbCerezleri({}), { fbp: null, fbc: null });
});

test('fbclidDenFbc: Meta biçimi; bozuk girdi null', () => {
  assert.equal(fbclidDenFbc('IwAR123', 1700000000000), 'fb.1.1700000000000.IwAR123');
  assert.equal(fbclidDenFbc(''), null);
  assert.equal(fbclidDenFbc('a b c'), null, 'Boşluklu değer geçerli bir fbclid değil.');
});

test('⚠️ istemciIp: IPv6 eşleştirilmiş IPv4 öneki DÜŞER (Meta düz IPv4 bekliyor)', () => {
  assert.equal(istemciIp({ ip: '::ffff:1.2.3.4' }), '1.2.3.4');
  assert.equal(istemciIp({ ip: '2a01:4f8::1' }), '2a01:4f8::1');
  assert.equal(istemciIp({ socket: { remoteAddress: '9.9.9.9' } }), '9.9.9.9');
  assert.equal(istemciIp({}), null);
});

test('⚠️⚠️ kullaniciVerisi: KİŞİSEL ALAN HASH, TEKNİK ALAN HAM (ikisi de sessiz hata sınıfı)', () => {
  const v = kullaniciVerisi({
    eposta: 'Ali@Example.com', telefon: '0532 123 45 67', ad: 'Ali', soyad: 'Yılmaz',
    disKimlik: 'user-1', sehir: 'İstanbul', postaKodu: '34 000', ulke: 'Türkiye',
    ip: '1.2.3.4', tarayici: 'UA/1', fbp: 'fb.1.a.b', fbc: 'fb.1.c.d',
  });
  // Hash'lenenler
  assert.deepEqual(v.em, [sha('ali@example.com')]);
  assert.deepEqual(v.ph, [sha('905321234567')]);
  assert.deepEqual(v.fn, [sha('ali')]);
  assert.deepEqual(v.ln, [sha('yılmaz')]);
  assert.deepEqual(v.external_id, [sha('user-1')]);
  assert.deepEqual(v.ct, [sha('istanbul')]);
  assert.deepEqual(v.zp, [sha('34000')]);
  assert.deepEqual(v.country, [sha('tr')]);
  // Ham gidenler: hash'lenirse eşleştirme SESSİZCE sıfırlanır
  assert.equal(v.client_ip_address, '1.2.3.4');
  assert.equal(v.client_user_agent, 'UA/1');
  assert.equal(v.fbp, 'fb.1.a.b');
  assert.equal(v.fbc, 'fb.1.c.d');
  // Ham kişisel veri HİÇBİR alanda görünmemeli
  const govde = JSON.stringify(v);
  for (const sir of ['ali@example.com', 'Ali@Example.com', '0532', 'Yılmaz', 'İstanbul']) {
    assert.equal(govde.includes(sir), false, `Ham kişisel veri sızdı: ${sir}`);
  }
});

test('kullaniciVerisi: boş alanlar hiç EKLENMEZ (Meta boş hash reddediyor)', () => {
  const v = kullaniciVerisi({ eposta: '', telefon: null, ip: '1.2.3.4' });
  assert.deepEqual(Object.keys(v), ['client_ip_address']);
});

test('⚠️⚠️ govdeKur: event_time SANİYE (ms gönderilirse Meta olayı gelecekte sayıp reddeder)', () => {
  const g = govdeKur({
    olay: OLAYLAR.ILGI, olayKimligi: 'abc', zamanMs: 1700000000000,
    kaynakAdres: 'https://x/y', kullanici: { em: ['h'] },
    ozelVeri: { value: 100, currency: 'TRY', bos: '', yok: null, tanimsiz: undefined },
  });
  const k = g.data[0];
  assert.equal(k.event_time, 1700000000);
  assert.equal(k.event_name, 'Lead');
  assert.equal(k.event_id, 'abc');
  assert.equal(k.action_source, 'website');
  assert.equal(k.event_source_url, 'https://x/y');
  assert.deepEqual(k.custom_data, { value: 100, currency: 'TRY' }, 'Boş/null/undefined temizlenmeli.');
  assert.equal('test_event_code' in g, false);
});

test('govdeKur: custom_data tamamen boşsa alan HİÇ eklenmez', () => {
  const g = govdeKur({ olay: OLAYLAR.KAYIT, ozelVeri: { a: null, b: '' } });
  assert.equal('custom_data' in g.data[0], false);
});

test('olayGonder: yapılandırma eksik / olay tanınmıyorsa ağ AÇILMAZ', async () => {
  let cagrildi = false;
  const spy = async () => { cagrildi = true; };
  assert.deepEqual(
    await olayGonder({ pikselKimligi: '', erisimJetonu: 'j', olay: OLAYLAR.ILGI, gonderFn: spy }),
    { gonderildi: false, sebep: 'yapilandirilmadi' },
  );
  assert.deepEqual(
    await olayGonder({ pikselKimligi: '1234567890', erisimJetonu: '', olay: OLAYLAR.ILGI, gonderFn: spy }),
    { gonderildi: false, sebep: 'yapilandirilmadi' },
  );
  /* ⚠️ Ad kümesi KAPALI: yanlış yazılmış bir ad ("Purchese") Meta'da sessizce
     "özel olay" kovasına düşer ve hazır dönüşüm optimizasyonlarına girmez. */
  assert.deepEqual(
    await olayGonder({ pikselKimligi: '1234567890', erisimJetonu: 'j', olay: 'Purchese', gonderFn: spy }),
    { gonderildi: false, sebep: 'bilinmeyen_olay' },
  );
  assert.equal(cagrildi, false, 'Geçersiz yapılandırmada ağ isteği açılmamalı.');
});

test('olayGonder: piksel kimliği YALNIZ RAKAM olmalı (biçimi bozuk değerle istek açma)', async () => {
  let cagrildi = false;
  const r = await olayGonder({
    pikselKimligi: 'AW-18344712328', erisimJetonu: 'j', olay: OLAYLAR.ILGI,
    gonderFn: async () => { cagrildi = true; },
  });
  assert.equal(r.gonderildi, false);
  assert.equal(cagrildi, false);
});

test('⚠️⚠️ olayGonder: ERİŞİM JETONU GÖVDEDE, ADRESTE DEĞİL (adres her yere ham yazılıyor)', async () => {
  let yakalanan = null;
  const r = await olayGonder({
    pikselKimligi: '1234567890123', erisimJetonu: 'GIZLI-JETON', apiSurumu: 'v21.0',
    olay: OLAYLAR.SATIN_ALMA, olayKimligi: 'odeme-1', zamanMs: 1700000000000,
    kullanici: { em: ['h'] }, ozelVeri: { value: 9000, currency: 'TRY' },
    gonderFn: async (u, b) => { yakalanan = { u, b }; },
  });
  assert.deepEqual(r, { gonderildi: true });
  assert.equal(yakalanan.u, 'https://graph.facebook.com/v21.0/1234567890123/events');
  assert.equal(
    yakalanan.u.includes('GIZLI-JETON'), false,
    'Jeton adreste: erişim kaydına, hata izine ve vekil günlüğüne ham yazılır.',
  );
  assert.equal(yakalanan.b.access_token, 'GIZLI-JETON');
  assert.equal(yakalanan.b.data[0].event_name, 'Purchase');
  assert.equal(yakalanan.b.data[0].event_id, 'odeme-1');
});

test('olayGonder: test kodu verilirse gövdeye girer', async () => {
  let yakalanan = null;
  await olayGonder({
    pikselKimligi: '1234567890123', erisimJetonu: 'j', olay: OLAYLAR.ILGI, testKodu: 'TEST123',
    gonderFn: async (u, b) => { yakalanan = b; },
  });
  assert.equal(yakalanan.test_event_code, 'TEST123');
});

test('⚠️ olayGonder: ağ hatası FIRLATMAZ, Meta hata mesajını taşır', async () => {
  const r = await olayGonder({
    pikselKimligi: '1234567890123', erisimJetonu: 'j', olay: OLAYLAR.ILGI,
    gonderFn: async () => {
      const e = new Error('Request failed');
      e.response = { data: { error: { message: 'Invalid parameter: event_time' } } };
      throw e;
    },
  });
  assert.deepEqual(r, { gonderildi: false, sebep: 'Invalid parameter: event_time' });
});

test('donusumKimligi: önek eklenir; boş değer null', () => {
  assert.equal(donusumKimligi('kayit', 'u1'), 'kayit:u1');
  assert.equal(donusumKimligi(null, 'p1'), 'p1');
  assert.equal(donusumKimligi('odeme', ''), null);
  assert.equal(donusumKimligi('odeme', undefined), null);
});

test('OLAYLAR: adlar Meta standart olay adlarıyla BİREBİR', () => {
  assert.deepEqual(OLAYLAR, {
    SAYFA: 'PageView',
    ILGI: 'Lead',
    KAYIT: 'CompleteRegistration',
    ODEME_BASLADI: 'InitiateCheckout',
    SATIN_ALMA: 'Purchase',
  });
});
