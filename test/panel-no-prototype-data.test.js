/**
 * Panel şablonunda KİŞİSEL / MÜŞTERİ verisi bulunmamalı.
 *
 * NEDEN: 2026-08-01'de bu hata iki kez vurdu. Panel şablonu (`renderOverview` içindeki
 * ~1300 satırlık markup) prototipten kopyalanmıştı ve prototipin demo kimliğini de
 * beraberinde getirmişti: "Kadirhan Aydın", "kadirhan@lagantyapi.com", "Merve Yılmaz",
 * "Lagant Dijital" ve 9 yerde gerçek bir müşterinin alan adı.
 *
 * MUTLU YOLDA GÖRÜNMÜYORLARDI — `bindAccount()` ve `.tn-name` doldurucusu gerçek veriyle
 * eziyordu. İki delik vardı:
 *   1. İlk boyamada FLAŞ (şablon senkron basılır, veri async gelir);
 *   2. `/api/auth/me` patlarsa `bindAccount` HİÇ çalışmaz → sahte kimlik KALICI olur.
 * Yani başka bir kullanıcı, yükleme anında ve API hatasında kalıcı olarak bir başkasının
 * adını, e-postasını ve bir müşterinin alan adını görebiliyordu.
 *
 * İlk düzeltme yalnız BİR örneği (hata ekranındaki selamlama) kapattı; sınıf açık kaldı ve
 * ikinci turda hepsi bulundu. Bu test SINIFI kilitler: prototipten yeni bir ekran
 * kopyalandığında demo kimliği sessizce geri gelemez.
 *
 * ⚠️ TUZAK — "Aydın" kara listeye KONMAZ: Türkçe'de "Aydınlatma Metni" (KVKK) ve
 * "Aydınlık tema" olarak geçiyor. Kara liste yalnız TEK ANLAMLI belirteçler içerir.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const APP_JS = readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
/** Yorumlar hariç: kod yorumları bug'ı ANLATABİLİR, kullanıcıya gösterilmez. */
const CODE = APP_JS.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/** Meşru e-postalar: kendi iletişim adresimiz + form placeholder'ları.
 *  ⚠️ BURAYA EKLEMEDEN ÖNCE DÜŞÜN. Bu nöbetçinin işi GERÇEK kişi verisini
 *     yakalamak (`kadirhan@lagantyapi.com` tam olarak böyle sızmıştı, bir
 *     input'un `value`sunda). Listeye yalnız GENERİK, kimseye ait olmayan
 *     placeholder'lar girer; gerçek bir adres eklemek nöbetçiyi işlevsiz
 *     kılar. `adiniz@eposta.com` giriş ekranının placeholder'ı (08-08 login
 *     tasarımıyla geldi) — uydurma alan adı, kimsenin adresi değil. */
const ALLOWED_EMAILS = new Set(['info@okamihub.com', 'ad@sirket.com', 'adiniz@eposta.com']);

/**
 * 2026-08-01'de sızmış ve temizlenmiş kimlikler — regresyon nöbetçisi.
 * Yalnız TEK ANLAMLI belirteçler (bkz. yukarıdaki "Aydın" tuzağı).
 */
const LEAKED_IDENTITIES = ['Kadirhan', 'lagantyapi', 'Lagant Dijital', 'Merve Yılmaz', 'Ahmet Er'];

/**
 * ⚠️⚠️ KENDİ YASAL ADIMIZ İSTİSNA — SİLME, GEVŞETME.
 * 08-08'de bu nöbetçi YANLIŞ ALARM verdi: `Kullanım Şartları` ekranına
 * 6563 s. E-Ticaret Kanunu md.3'ün zorunlu kıldığı künye eklendi
 * ("Hizmet sağlayıcı: Kadirhan Aydın … VKN … Adres …") ve `Kadirhan`
 * belirteci ona takıldı.
 * ⚠️ ÇÖZÜM `Kadirhan`I LİSTEDEN ÇIKARMAK DEĞİLDİ. Asıl sızıntı
 *    `kadirhan@lagantyapi.com` idi; belirteci silseydik o desen geri
 *    gelse nöbetçi susardı. Bunun yerine yalnız TAM yasal ad taranan
 *    metinden düşülüyor — yalın `Kadirhan` (e-posta, müşteri kaydı,
 *    prototip verisi) HÂLÂ yakalanıyor.
 * ⚠️ Yasal ad değişirse (unvan tescili, şirketleşme) burayı da güncelle,
 *    yoksa nöbetçi yine yanlış alarm verir. Tek kaynak:
 *    `landing/src/lib/kunye.ts` → `ad`.
 */
const KENDI_YASAL_AD = 'Kadirhan Aydın';

test('panel şablonunda daha önce sızmış kimlikler geri gelmemiş', () => {
  const taranan = CODE.split(KENDI_YASAL_AD).join('');
  const hits = LEAKED_IDENTITIES.filter((needle) => taranan.includes(needle));
  assert.deepEqual(
    hits,
    [],
    'Prototip kimliği panel şablonuna geri gelmiş. Bunlar GERÇEK kişi/müşteri verisi:\n'
    + 'yükleme anında flaş eder, /api/auth/me patlarsa KALICI görünür.\n'
    + `Bulunanlar: ${JSON.stringify(hits)}`
  );
});

test('şablonda sabit e-posta adresi yok (placeholder ve kendi adresimiz hariç)', () => {
  // `kadirhan@lagantyapi.com` tam olarak böyle gelmişti: bir input'un value'sunda.
  const found = [...new Set(CODE.match(/[a-zA-Z0-9._%-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [])];
  const unexpected = found.filter((e) => !ALLOWED_EMAILS.has(e));
  assert.deepEqual(
    unexpected,
    [],
    'Şablonda beklenmeyen sabit e-posta adresi var. Kullanıcı e-postası JS ile doldurulur\n'
    + '(bindAccount → input[type=email].value); şablona yazılan adres başkasının verisidir.\n'
    + `İzinliler: ${[...ALLOWED_EMAILS].join(', ')}\nBulunanlar: ${JSON.stringify(unexpected)}`
  );
});

test('profil alanları BOŞ gönderilir (JS dolduruyor, şablon ön-doldurmaz)', () => {
  // bindAccount() inputs[0..2]'yi user.name/username ile doldurur; şablonda dolu bir
  // value kalırsa o değer başka kullanıcıya AİT görünür ve yanlışlıkla kaydedilebilir.
  const fields = [...CODE.matchAll(/<div class="set-field"><label>([^<]*)<\/label><input class="input"([^>]*)>/g)];
  assert.ok(fields.length >= 4, `beklenenden az .set-field bulundu (${fields.length}) — parser bozulmuş olabilir`);

  const prefilled = fields
    .map(([, label, attrs]) => ({ label: label.trim(), value: (attrs.match(/value="([^"]*)"/) || [])[1] }))
    .filter(({ value }) => value != null && value !== '' && !value.includes('${'));

  assert.deepEqual(
    prefilled,
    [],
    'Profil/hesap alanı şablonda ÖN-DOLDURULMUŞ. Boş bırak, JS gerçek kullanıcıyla doldursun.\n'
    + `Dolu gelenler: ${JSON.stringify(prefilled, null, 2)}`
  );
});

test('tenant rozetleri gerçek bir müşteri alan adıyla değil, nötr metinle gönderilir', () => {
  // `.tn-name` 6 ekranın alt başlığında; JS (satır ~7000) aktif tenant alan adıyla ezer.
  // Şablonda gerçek bir alan adı kalırsa yükleme anında o müşterinin adı flaş eder.
  const badges = [...CODE.matchAll(/<b class="tn-name">([^<]*)<\/b>/g)].map((m) => m[1].trim());
  assert.ok(badges.length > 0, '.tn-name rozeti bulunamadı — şablon değiştiyse testi güncelle');

  const looksLikeDomain = badges.filter((t) => /\.[a-z]{2,}(\.[a-z]{2,})?$/.test(t) && !t.startsWith('ornek'));
  assert.deepEqual(
    looksLikeDomain,
    [],
    'tn-name rozetinde gerçek görünen bir alan adı var; nötr bir metin kullan ("siteniz").\n'
    + `Bulunanlar: ${JSON.stringify(looksLikeDomain)}`
  );
});
