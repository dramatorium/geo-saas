/**
 * MIGRATION GÜVENLİĞİ NÖBETÇİSİ.
 *
 * ⚠️⚠️ NEDEN: "prisma migrate çalıştı" tek başına üretim güvenliği değil.
 *    Üretimde migration'lar API konteynerinin AÇILIŞINDA koşuyor
 *    (`docker-compose.yml`: `npx prisma migrate deploy && node server.js`),
 *    yani bir migration ne kadar sürerse API o kadar süre AÇILMIYOR.
 *
 * ⚠️ BUGÜN ACİL DEĞİL, ÖNLEYİCİ: üretimdeki en büyük tablo 226 satır
 *    (ölçüldü 2026-08-21). Bu denetim tablolar büyümeden önce deseni yakalamak
 *    için var.
 *
 * ⚠️⚠️ NÖBETÇİNİN KENDİSİ ÖLEBİLİR. Bir regex bozulursa `denetle()` hiçbir
 *    bulgu üretmez ve test SESSİZCE yeşil kalır: koruma gitmiş, gösterge yeşil.
 *    Bu yüzden aşağıda SENTETİK migration'larla her kuralın hâlâ ateşlendiği
 *    ayrıca sınanıyor. Bu depoda en pahalı nöbetçi arızası bu sınıftan.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { denetle, tabanda, TABAN_SON, TABAN_SAYISI, KURALLAR , TABAN_KLASORLERI } from '../scripts/migration-lint.mjs';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GERCEK = path.join(KOK, 'prisma', 'migrations');

/** Sentetik migration klasörü kurar, geri çağırır, siler. */
function sahteMigrationlar(dosyalar, fn) {
  const kok = mkdtempSync(path.join(tmpdir(), 'migration-lint-'));
  try {
    for (const [ad, sql] of Object.entries(dosyalar)) {
      mkdirSync(path.join(kok, ad), { recursive: true });
      writeFileSync(path.join(kok, ad, 'migration.sql'), sql, 'utf8');
    }
    return fn(kok);
  } finally {
    rmSync(kok, { recursive: true, force: true });
  }
}

/* Tabandan SONRA gelen bir ad; denetimi kıran dal buradan sınanıyor. */
const YENI = '29990101000000_sentetik';

test('gerçek migration klasöründe denetimi KIRAN bulgu yok', () => {
  const s = denetle();
  const rapor = s.bulgular.map((b) => `\n  ${b.migration} [${b.kod}] ${b.tablo}: ${b.ifade}`).join('');
  assert.equal(s.bulgular.length, 0,
    'Yeni migration(lar)da üretimde kilit üretebilecek desen var. '
    + 'Ya güvenli biçime çevir (expand/contract), ya migration dosyasına '
    + '`-- lint-izin: <kod> <gerekçe>` yaz. '
    + '⚠️ İzin notunu migration UYGULANMADAN ÖNCE ekle: Prisma dosyanın checksum\'ını '
    + 'tutuyor, sonradan değiştirmek `migrate deploy`i kırar.'
    + rapor);
});

test('taban sayısı sabitle uyuşuyor (geriye tarihli migration sızmasın)', () => {
  /* ⚠️⚠️ BU İDDİA OLMAZSA TABAN KAPISI DELİNİR. Biri bugün geriye tarihli bir
     klasör adı (örn. 20260101...) yaratırsa `tabanda()` ona da "devralınan"
     der ve denetim onu hiç görmez. Sayı sabitlenince böyle bir ekleme
     kırmızıya döner. */
  const klasorler = readdirSync(GERCEK).filter((d) => existsSync(path.join(GERCEK, d, 'migration.sql')));
  const devralinan = klasorler.filter(tabanda);
  assert.equal(devralinan.length, TABAN_SAYISI,
    `Devralınan taban ${devralinan.length}, sabit ${TABAN_SAYISI}. `
    + 'Geriye tarihli bir migration eklendiyse adını ileri al; taban gerçekten büyüdüyse '
    + 'TABAN_SON ve TABAN_SAYISI birlikte güncellenmeli (ve bunun gerekçesi olmalı).');
});

test('TABAN_SON gerçekten var olan bir migration', () => {
  assert.ok(existsSync(path.join(GERCEK, TABAN_SON, 'migration.sql')),
    `TABAN_SON (${TABAN_SON}) diye bir migration yok; sabit eskimiş.`);
});

test('⚠️⚠️ her kural HÂLÂ ateşleniyor (nöbetçi sessizce ölmesin)', () => {
  /* Her kural için, o kuralı tetiklemesi gereken en küçük SQL. Bir regex
     bozulursa buradaki karşılığı düşer ve test kırmızıya döner. */
  const ornekler = {
    'index-kilidi': 'CREATE INDEX "X_a_idx" ON "Eski"("a");',
    'kolon-tipi': 'ALTER TABLE "Eski" ALTER COLUMN "a" TYPE TEXT;',
    'not-null-tarama': 'ALTER TABLE "Eski" ALTER COLUMN "a" SET NOT NULL;',
    'zorunlu-kolon': 'ALTER TABLE "Eski" ADD COLUMN "b" TEXT NOT NULL;',
    'kisit-dogrulama': 'ALTER TABLE "Eski" ADD CONSTRAINT "fk" FOREIGN KEY ("a") REFERENCES "Y"("id");',
    'yikici': 'ALTER TABLE "Eski" DROP COLUMN "a";',
    'kosulsuz-yazma': 'UPDATE "Eski" SET "a" = 1;',
  };
  assert.deepEqual(
    Object.keys(ornekler).sort(),
    KURALLAR.map((k) => k.kod).sort(),
    'Kural listesi ile örnek listesi ayrıştı; yeni kural eklendiyse örneğini de ekle.',
  );

  for (const [kod, sql] of Object.entries(ornekler)) {
    const s = sahteMigrationlar({ [YENI]: sql }, (kok) => denetle({ kok }));
    const kodlar = s.bulgular.map((b) => b.kod);
    assert.ok(kodlar.includes(kod),
      `'${kod}' kuralı artık ateşlenmiyor: regex bozulmuş olabilir. SQL: ${sql}`);
  }
});

test('⚠️⚠️ NOT NULL kolon: SABİT varsayılan güvenli, VOLATILE değil', () => {
  /* ⚠️ PostgreSQL 11'den beri `ADD COLUMN ... NOT NULL DEFAULT <sabit>` tabloyu
     YENİDEN YAZMIYOR (varsayılan katalogda tutuluyor). Bu muafiyet olmadan kural
     en yaygın ve tamamen güvenli kolon eklemede alarm veriyor; öyle bir denetim
     kapatılır. Ölçüldü: muafiyet devralınan tabandaki bulguyu 27 → 22 indirdi.
     ⚠️ Muafiyet SABİT değere özgü: `gen_random_uuid()` gibi VOLATILE bir
        varsayılan her satır için ayrı değer üretmek zorunda ve tabloyu GERÇEKTEN
        yeniden yazar.
     ⚠️ Bu ayrımın ilk hâli KAÇIRIYORDU: `[A-Z_]+` geri izleme yapıp
        `gen_random_uui`de duruyor, ardından gelen `d` yüzünden "( değil" kontrolü
        boşa geçiyordu. `\\b` sınırı eklendi; aşağıdaki son vaka onu kolluyor. */
  const vakalar = [
    ['DEFAULT yok', 'ALTER TABLE "Eski" ADD COLUMN "a" INTEGER NOT NULL;', true],
    ['sabit sayı', 'ALTER TABLE "Eski" ADD COLUMN "a" INTEGER NOT NULL DEFAULT 1;', false],
    ['metin', `ALTER TABLE "Eski" ADD COLUMN "a" TEXT NOT NULL DEFAULT 'v1';`, false],
    ['boolean', 'ALTER TABLE "Eski" ADD COLUMN "a" BOOLEAN NOT NULL DEFAULT false;', false],
    ['VOLATILE fonksiyon', 'ALTER TABLE "Eski" ADD COLUMN "a" UUID NOT NULL DEFAULT gen_random_uuid();', true],
  ];
  for (const [ad, sql, bulguBekleniyor] of vakalar) {
    const s = sahteMigrationlar({ [YENI]: sql }, (kok) => denetle({ kok }));
    const oldu = s.bulgular.some((b) => b.kod === 'zorunlu-kolon');
    assert.equal(oldu, bulguBekleniyor,
      `${ad}: ${bulguBekleniyor ? 'bulgu bekleniyordu, çıkmadı' : 'yanlış pozitif'} — ${sql}`);
  }
});

test('⚠️ AYNI migration\'da yaratılan tablo muaf (gürültü kesici)', () => {
  /* Bu muafiyet olmadan denetim 34 sahte CREATE INDEX bulgusu veriyordu ve
     okunmaz hâle gelirdi. Yeni ve boş tabloda kilitlenecek satır yok. */
  const sql = `
    CREATE TABLE "Yeni" ("id" TEXT NOT NULL, "a" TEXT NOT NULL);
    CREATE INDEX "Yeni_a_idx" ON "Yeni"("a");
    ALTER TABLE "Yeni" ADD CONSTRAINT "fk" FOREIGN KEY ("a") REFERENCES "Y"("id");
  `;
  const s = sahteMigrationlar({ [YENI]: sql }, (kok) => denetle({ kok }));
  assert.deepEqual(s.bulgular, [], 'yeni yaratılan tabloda alarm verildi; denetim gürültüye boğulur.');
});

test('muafiyet SADECE aynı dosyadaki tabloya, başka dosyaya sızmıyor', () => {
  /* ⚠️ Muafiyet dosya başına hesaplanmalı. Global bir küme tutulsaydı, bir
     migration'da yaratılan tablo SONRAKİ migration'larda da muaf sayılırdı ve
     denetim tam da tehlikeli olan durumu (dolu tabloya index) kaçırırdı. */
  const s = sahteMigrationlar({
    '29990101000000_yaratir': 'CREATE TABLE "Yeni" ("id" TEXT NOT NULL);',
    '29990102000000_index_kurar': 'CREATE INDEX "Yeni_id_idx" ON "Yeni"("id");',
  }, (kok) => denetle({ kok }));
  assert.equal(s.bulgular.length, 1, 'muafiyet dosyalar arası sızıyor.');
  assert.equal(s.bulgular[0].kod, 'index-kilidi');
});

test('`-- lint-izin:` bulguyu izinliye çeviriyor', () => {
  const sql = '-- lint-izin: index-kilidi tablo boyutu olculdu, 200 satir, kilit ihmal edilebilir\n'
    + 'CREATE INDEX "X_a_idx" ON "Eski"("a");';
  const s = sahteMigrationlar({ [YENI]: sql }, (kok) => denetle({ kok }));
  assert.deepEqual(s.bulgular, []);
  assert.equal(s.izinliler.length, 1);
  assert.match(s.izinliler[0].gerekce, /200 satir/);
});

test('⚠️ GEREKÇESİZ izin kabul edilmiyor (kapatılmış denetim olmasın)', () => {
  const sql = '-- lint-izin: index-kilidi kisa\nCREATE INDEX "X_a_idx" ON "Eski"("a");';
  const s = sahteMigrationlar({ [YENI]: sql }, (kok) => denetle({ kok }));
  assert.equal(s.bulgular.length, 1, 'gerekçesiz izin denetimi kapattı.');
  assert.deepEqual(s.izinliler, []);
});

test('izin YALNIZ adı geçen kurala geçerli, dosyanın tamamına değil', () => {
  const sql = '-- lint-izin: index-kilidi bu index icin olculdu ve kabul edildi\n'
    + 'CREATE INDEX "X_a_idx" ON "Eski"("a");\n'
    + 'ALTER TABLE "Eski" DROP COLUMN "b";';
  const s = sahteMigrationlar({ [YENI]: sql }, (kok) => denetle({ kok }));
  assert.equal(s.bulgular.length, 1, 'bir kurala verilen izin başka kuralı da kapattı.');
  assert.equal(s.bulgular[0].kod, 'yikici');
});

test('tabandaki migration denetimi KIRMIYOR ama raporlanıyor', () => {
  /* ⚠️ Taban değiştirilemez (Prisma checksum tutuyor), o yüzden kırmıyor;
     ama görünmez de olmamalı, yoksa borç sessizce kaybolur.
     ⚠️ Klasör adı UYDURMA OLAMAZ (2026-08-22): taban artık ad karşılaştırması
        değil, dondurulmuş bir LİSTE. Gerçek bir taban adı kullanılıyor. */
  const tabanAdi = [...TABAN_KLASORLERI][0];
  const s = sahteMigrationlar({
    [tabanAdi]: 'CREATE INDEX "X_a_idx" ON "Eski"("a");',
  }, (kok) => denetle({ kok }));
  assert.deepEqual(s.bulgular, [], 'devralınan taban denetimi kırdı.');
  assert.equal(s.devralinan.length, 1, 'devralınan bulgu raporlanmıyor; borç görünmez oluyor.');
});

test('⚠️⚠️ damgası ESKİ ama tabanda OLMAYAN migration denetimi KIRIYOR', () => {
  /* Kapı `klasor <= TABAN_SON` idi, yani leksikografik: 20 Ağustos 18:00'den
     önce açılıp sonra birleştirilen bir dal (ya da saati kaymış bir makine)
     sessizce "devralınan" sayılıp denetimi kırmıyordu. Ölçüldü: içinde
     `DROP TABLE "Payment"` olan `20260820170000_gec_kalan_dal` serbest geçti. */
  const s = sahteMigrationlar({
    '20260820170000_gec_kalan_dal': 'DROP TABLE "Payment";',
  }, (kok) => denetle({ kok }));
  assert.equal(s.devralinan.length, 0, 'yeni migration "devralınan" sayıldı: tabana kaçış yolu var');
  assert.equal(s.bulgular.length, 1, 'eski damgalı yeni migration denetimi kırmıyor');
  assert.equal(s.bulgular[0].kod, 'yikici');
});

test('⚠️⚠️ kurallar İFADE BAŞINA uygulanıyor (yeni tablo muafiyeti komşuyu kapatmıyor)', () => {
  /* Desenler `[\s\S]{0,200}?` köprüsü taşıyor ve dosyanın tamamında aranınca
     regex bir sonraki ifadedeki tehlikeli parçaya ulaşabiliyordu; hedef tablo
     yanlış çözülüyor ve o tablo aynı migration'da yaratılmışsa muafiyet bulguyu
     TAMAMEN düşürüyordu. Prisma tipik olarak tam bu biçimi üretiyor. */
  const sql = 'CREATE TABLE "Yeni" ("id" TEXT NOT NULL, CONSTRAINT "Yeni_pkey" PRIMARY KEY ("id"));\n'
    + 'ALTER TABLE "Yeni" ADD COLUMN "x" TEXT;\n'
    + 'ALTER TABLE "User" ALTER COLUMN "email" SET NOT NULL;';
  const s = sahteMigrationlar({ [YENI]: sql }, (kok) => denetle({ kok }));
  assert.equal(s.bulgular.length, 1,
    'komşu CREATE TABLE, var olan tablodaki kilitleyici DDL\'i gizledi');
  assert.equal(s.bulgular[0].tablo, 'User');
  assert.equal(s.bulgular[0].kod, 'not-null-tarama');
});
