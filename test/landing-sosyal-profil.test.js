/**
 * SOSYAL PROFİLLER: FOOTER ↔ `sameAs` AYNI OLMAK ZORUNDA.
 *
 * ⚠️⚠️ NEDEN VAR. `Organization.sameAs` varlık eşleştirmesinin en değerli alanı:
 *    AI motorları "Okami kimdir" sorusunu marka adından değil BAĞLANMIŞ
 *    PROFİLLERDEN kuruyor. Sayfada görünen bağlantı ile şemada bildirilen adres
 *    ayrışırsa motor ikisini aynı varlık sayamaz ve bildirim değerini kaybeder.
 *
 *    Ayrışma sessiz olur: footer'a yeni bir hesap eklemek kolay, JSON-LD'ye
 *    eklemeyi hatırlamak zor, ve kimse JSON-LD'ye bakmıyor. Aynı sınıf bu
 *    depoda daha önce fiyat tarafında çıktı (bkz. `landing-paket-matrisi`).
 *
 * ⚠️ TEST SAYIYI DEĞİL EŞLEŞMEYİ kilitliyor: yeni profil eklemek serbest, ama
 *    iki yere birden eklenmek zorunda.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const layout = readFileSync(new URL('../landing/src/app/layout.tsx', import.meta.url), 'utf8');
const footer = readFileSync(new URL('../landing/src/components/sections/Footer.tsx', import.meta.url), 'utf8');

/** `sameAs` dizisindeki adresler. */
function semadakiProfiller() {
  const m = /sameAs:\s*\[([^\]]*)\]/.exec(layout);
  assert.ok(m, '`sameAs` alani bulunamadi; kaldirildiysa bu test de gozden gecirilmeli');
  return [...m[1].matchAll(/"(https?:\/\/[^"]+)"/g)].map((x) => x[1]);
}

/** Footer'daki DIŞ profil bağlantıları (mailto ve kendi alan adımız hariç). */
function footerdakiProfiller() {
  return [...footer.matchAll(/href="(https?:\/\/[^"]+)"/g)]
    .map((x) => x[1])
    .filter((u) => !u.includes('okamihub.com'));
}

test('SOSYAL: footer ve `sameAs` AYNI adresleri tasiyor', () => {
  const sema = semadakiProfiller().slice().sort();
  const ekran = footerdakiProfiller().slice().sort();
  assert.deepEqual(
    ekran, sema,
    'footer ile JSON-LD ayristi. Yeni profil IKI yere birden eklenmeli:\n'
      + `  footer: ${ekran.join(', ') || '(yok)'}\n`
      + `  sameAs: ${sema.join(', ') || '(yok)'}`,
  );
});

test('SOSYAL: adresler KANONIK, alt sayfa degil', () => {
  /* ⚠️ LinkedIn `/about/`, Instagram `/reels/` gibi ekler alt sayfadir; `sameAs`
     kanonik profil adresini ister, yoksa ayni varlik iki dugum gibi gorunur. */
  const yasakEk = /\/(about|reels|posts|feed|detail|tagged)\/?$/i;
  const bozuk = semadakiProfiller().filter((u) => yasakEk.test(new URL(u).pathname));
  assert.deepEqual(bozuk, [], 'alt sayfa adresi kanonik profil yerine kullanilmis: ' + bozuk.join(', '));
});

test('SOSYAL: her profil baglantisinin ERISILEBILIR etiketi var', () => {
  /* Ikon-only baglanti ekran okuyucuda "link" diye okunur; etiket zorunlu. */
  for (const url of footerdakiProfiller()) {
    const i = footer.indexOf(url);
    const pencere = footer.slice(i, i + 320);
    assert.match(
      pencere, /aria-label="Okami [^"]+"/,
      `etiketi olmayan sosyal baglanti: ${url}`,
    );
  }
});

test('SOSYAL: profiller HTTPS ve gercek alan adi', () => {
  /* ⚠️ Sahte veya bos profil baglamak varlik eslestirmesini BOZAR; layout.tsx
     notunun asil uyarisi buydu. En azindan seklen gecerli olduklarini kilitle. */
  for (const url of semadakiProfiller()) {
    const u = new URL(url);
    assert.equal(u.protocol, 'https:', `HTTPS degil: ${url}`);
    assert.ok(u.hostname.includes('.'), `gecersiz alan adi: ${url}`);
    assert.ok(u.pathname.length > 1, `profil yolu bos, alan adi koku baglanmis: ${url}`);
  }
});
