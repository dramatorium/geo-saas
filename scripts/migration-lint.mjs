/**
 * MIGRATION GÜVENLİK DENETİMİ.
 *
 * ⚠️⚠️ NEDEN VAR: "prisma migrate çalıştı" tek başına üretim güvenliği DEĞİL.
 *    Üretimde migration'lar API konteynerinin AÇILIŞINDA koşuyor
 *    (`docker-compose.yml`: `npx prisma migrate deploy && node server.js`),
 *    yani bir migration ne kadar sürerse API o kadar süre AÇILMIYOR. Büyük bir
 *    tabloda kilitleyen bir DDL, doğrudan kesinti demek.
 *
 * ⚠️⚠️ BUGÜN ACİL DEĞİL, ÖNLEYİCİ. Üretimde ölçüldü (2026-08-21): en büyük
 *    tablo `JobQueueTracker` 226 satır, veritabanının tamamı 594 KB. Bu
 *    boyutta hiçbir DDL kilitlenme üretmiyor. Bu denetim, tablolar büyüdüğünde
 *    tehlikeli deseni ÖNCEDEN yakalamak için var. "Sonra bakarız" dendiğinde
 *    bakılacak an, zaten kesinti yaşandığı an oluyor.
 *
 * ⚠️⚠️ EN ÖNEMLİ AYRIM: AYNI MIGRATION'DA YARATILAN TABLO ZARARSIZDIR.
 *    Yeni ve boş bir tabloda index kurmak, kısıt eklemek, NOT NULL kolon
 *    eklemek kilitlenecek bir şey bulamaz. Bu ayrım yapılmazsa denetim 55
 *    migration'ın çoğunda alarm verir, gürültüden okunmaz olur ve kapatılır.
 *    Ölçüldü: ayrım olmadan 34 `CREATE INDEX` bulgusu çıkıyor, ayrımla çok azı
 *    kalıyor.
 *
 * ⚠️ `CONCURRENTLY` DROP-IN ÇÖZÜM DEĞİL. Postgres 16'da ölçüldü (atılabilir
 *    konteyner):
 *      BEGIN; CREATE INDEX CONCURRENTLY ...; COMMIT;
 *        -> ERROR: CREATE INDEX CONCURRENTLY cannot run inside a transaction block
 *      transaction DIŞINDA -> çalışıyor
 *    Migration dosyasına `CONCURRENTLY` yazıp geçmek migration'ı KIRAR.
 *    Doğru yol: index'i migration dışında, elle ve transaction'sız uygulamak,
 *    sonra migration'ı `-- lint-izin:` notuyla geçirmek.
 *
 * Kullanım:
 *   node scripts/migration-lint.mjs            # tüm migration'ları denetle
 *   node scripts/migration-lint.mjs --hepsi    # izinli olanları da göster
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIGRATIONS = path.join(KOK, 'prisma', 'migrations');

/**
 * ⚠️ KAÇIŞ KAPISI: bir migration'da tehlikeli desen BİLEREK varsa, dosyanın
 *    içine gerekçesiyle şu satır yazılır:
 *      -- lint-izin: <kural-kodu> <neden>
 *    Gerekçe zorunlu (en az 15 karakter). Gerekçesiz izin, kapatılmış denetimdir.
 *
 * ⚠️⚠️ BU NOTU UYGULANMIŞ BİR MIGRATION'A SONRADAN EKLEME. Prisma her migration
 *    dosyasının SHA'sını `_prisma_migrations.checksum` kolonunda tutuyor
 *    (üretimde doğrulandı: kolon var ve NOT NULL) ve dosya değişirse
 *    `migrate deploy` "migration file has been modified" diyerek DURUYOR.
 *    Yorum eklemek de dosyayı değiştirir. Yani izin notu, migration HENÜZ
 *    UYGULANMAMIŞKEN yazılır; bu yüzden denetimin `npm test` içinde, yani
 *    daha yerelde koşması önemli.
 */
const IZIN_DESENI = /--\s*lint-izin:\s*([\w-]+)\s+(.{15,})/gi;

/**
 * ⚠️⚠️ TABAN: denetim 2026-08-21'de eklendi ve bu tarihe kadarki migration'lar
 *    ZATEN UYGULANMIŞ, yani DEĞİŞTİRİLEMEZ (yukarıdaki checksum notu). Onlara
 *    izin notu yazmak üretim deploy'unu kırardı. Bu yüzden taban devralınıyor:
 *    adı `TABAN_SON`dan küçük veya eşit olan migration'lar raporlanır ama
 *    denetimi KIRMAZ.
 *    Ölçülen taban: 55 migration (0_init + 54 damgalı), 27 tehlikeli desen.
 *    ⚠️ Bugün hiçbiri gerçek risk taşımıyor: üretimdeki en büyük tablo 226
 *       satır. Taban, "geçmişi temizleyemiyoruz" demenin dürüst yolu.
 */
export const TABAN_SON = '20260820180000_workspace_plan_hatirlatma';
export const TABAN_SAYISI = 55;

/** Migration devralınan tabanda mı (yani dokunulamaz mı)? */
export function tabanda(klasor) {
  /* `0_init` sayısal önek yüzünden lexicographic sıralamada en başta kalır. */
  return klasor <= TABAN_SON;
}

/* Kurallar. `hedef` fonksiyonu, ifadenin dokunduğu tablo adını çıkarıyor;
   null dönerse tablo çözülemedi demektir ve kural yine de uygulanır. */
export const KURALLAR = [
  {
    kod: 'index-kilidi',
    baslik: 'Var olan tabloda CREATE INDEX',
    aciklama: 'Yazma işlemlerini index kurulana kadar kilitler. Büyük tabloda kesinti demek. '
      + 'CONCURRENTLY migration içinde ÇALIŞMAZ (transaction); index\'i migration dışında elle uygula.',
    desen: /CREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+NOT\s+EXISTS\s+)?"?[\w.]+"?\s+ON\s+"?([\w.]+)"?/gi,
    hedefGrubu: 1,
  },
  {
    kod: 'kolon-tipi',
    baslik: 'ALTER COLUMN ... TYPE',
    aciklama: 'Tabloyu bütünüyle yeniden yazar ve ACCESS EXCLUSIVE kilit tutar. '
      + 'Doğru yol: yeni kolon ekle, arka planda doldur, sonra eskisini düşür (expand/contract).',
    desen: /ALTER\s+TABLE\s+"?([\w.]+)"?[\s\S]{0,200}?ALTER\s+COLUMN\s+"?[\w]+"?\s+(?:SET\s+DATA\s+)?TYPE\s/gi,
    hedefGrubu: 1,
  },
  {
    kod: 'not-null-tarama',
    baslik: 'SET NOT NULL',
    aciklama: 'Tabloyu baştan sona tarar ve kilit tutar. '
      + 'Doğru yol: önce NOT VALID CHECK ekle, VALIDATE et, sonra SET NOT NULL.',
    desen: /ALTER\s+TABLE\s+"?([\w.]+)"?[\s\S]{0,200}?SET\s+NOT\s+NULL/gi,
    hedefGrubu: 1,
  },
  {
    kod: 'zorunlu-kolon',
    baslik: 'Var olan tabloya DEFAULT\'suz NOT NULL kolon',
    aciklama: 'DEFAULT yoksa dolu tabloda migration PATLAR (mevcut satırlara ne yazılacağı belli değil). '
      + 'Sabit bir DEFAULT ver, ya da expand/contract sırası izle.',
    /* ⚠️⚠️ SABİT DEFAULT'LU NOT NULL KOLON GÜVENLİ, BİLEREK MUAF (08-21 düzeltmesi).
       PostgreSQL 11'den beri `ADD COLUMN ... NOT NULL DEFAULT <sabit>` tabloyu
       YENİDEN YAZMIYOR: varsayılan katalogda tutuluyor, satırlara dokunulmuyor.
       Bu muafiyet olmadan kural, tamamen güvenli ve en yaygın kolon eklemede
       alarm veriyor; öyle bir denetim kapatılır.
       ⚠️ MUAFİYET SABİT DEĞERE ÖZGÜ. `DEFAULT gen_random_uuid()` gibi VOLATILE
          bir varsayılan her satır için ayrı değer üretmek zorunda ve tabloyu
          GERÇEKTEN yeniden yazar; bu yüzden fonksiyon çağrısı biçimindeki
          varsayılanlar muaf DEĞİL. */
    /* ⚠️ `\b` ŞART (08-21, beş vakalık denemede yakalandı). Sınır olmadan
       `[A-Z_]+` geri izleme yapıp `gen_random_uui`de durabiliyor; ardından
       gelen karakter `d` olduğu için `(?!\s*\()` kontrolü BOŞA GEÇİYOR ve
       volatile varsayılan güvenli sayılıyordu. `\b` kısmi eşleşmeyi kapatıyor. */
    desen: /ALTER\s+TABLE\s+"?([\w.]+)"?[\s\S]{0,300}?ADD\s+COLUMN\s+[^;]*?NOT\s+NULL(?![^;,]*DEFAULT\s+(?:'[^']*'|-?\d[\d.]*|TRUE\b|FALSE\b|NULL\b|"[\w]+"|[A-Z_][A-Z_0-9]*\b(?!\s*\()))/gi,
    hedefGrubu: 1,
  },
  {
    kod: 'kisit-dogrulama',
    baslik: 'FOREIGN KEY / CHECK kısıtı NOT VALID olmadan',
    aciklama: 'Kısıt eklenirken tablo baştan sona doğrulanır ve kilit tutulur. '
      + 'Doğru yol: NOT VALID ile ekle, sonra ayrı adımda VALIDATE CONSTRAINT.',
    desen: /ALTER\s+TABLE\s+"?([\w.]+)"?[\s\S]{0,400}?ADD\s+CONSTRAINT\s+[^;]*?(?:FOREIGN\s+KEY|CHECK)(?![^;]*NOT\s+VALID)/gi,
    hedefGrubu: 1,
  },
  {
    kod: 'yikici',
    baslik: 'DROP COLUMN / DROP TABLE / RENAME',
    aciklama: 'Eski sürüm uygulama hâlâ o adı kullanıyorsa anında hata verir. '
      + 'Doğru yol (contract): önce kodu o alandan kes, yayına al, SONRAKİ sürümde düşür.',
    desen: /ALTER\s+TABLE\s+"?([\w.]+)"?[\s\S]{0,200}?(?:DROP\s+COLUMN|RENAME\s+(?:TO|COLUMN))|DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?"?([\w.]+)"?/gi,
    hedefGrubu: 1,
    /* ⚠️ Yıkıcı ifade YENİ tabloda bile anlamlı olabilir mi? Hayır: aynı
       migration'da yaratılıp yine aynı migration'da düşürülen tablo zaten
       kimseyi ilgilendirmiyor. Yeni-tablo muafiyeti burada da geçerli. */
  },
  {
    kod: 'kosulsuz-yazma',
    baslik: 'WHERE olmadan UPDATE / DELETE',
    aciklama: 'Tablodaki HER satıra dokunur; uzun transaction ve kilit üretir. '
      + 'Doğru yol: parçalı (batched) güncelleme, migration dışında.',
    desen: /^[ \t]*(?:UPDATE\s+"?([\w.]+)"?\s+SET\b(?![^;]*\bWHERE\b)|DELETE\s+FROM\s+"?([\w.]+)"?\s*;)/gim,
    hedefGrubu: 1,
    yeniTabloMuaf: false, // veri yazımı yeni tabloda da anlamsız değil ama zararsız; aşağıda ele alınıyor
  },
];

/** Bir migration dosyasında YARATILAN tabloların adları. */
export function yaratilanTablolar(sql) {
  const set = new Set();
  for (const m of sql.matchAll(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?"?([\w.]+)"?/gi)) {
    set.add(m[1].replace(/^public\./, ''));
  }
  return set;
}

/** SQL yorumlarını satır sayısını bozmadan siler. */
function yorumsuz(sql) {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/--[^\n]*/g, '');
}

/** Dosyadaki `-- lint-izin:` satırlarından kural kodlarını toplar. */
export function izinler(hamSql) {
  const harita = new Map();
  for (const m of hamSql.matchAll(IZIN_DESENI)) harita.set(m[1], m[2].trim());
  return harita;
}

/** Tüm migration'ları denetler. */
export function denetle({ kok = MIGRATIONS } = {}) {
  if (!existsSync(kok)) return { migrationlar: 0, bulgular: [], izinliler: [], devralinan: [], tabandakiler: 0 };
  const klasorler = readdirSync(kok).filter((d) => existsSync(path.join(kok, d, 'migration.sql'))).sort();

  const bulgular = [];
  const izinliler = [];
  const devralinan = [];
  for (const klasor of klasorler) {
    const dosya = path.join(kok, klasor, 'migration.sql');
    const ham = readFileSync(dosya, 'utf8');
    const sql = yorumsuz(ham);
    const yeni = yaratilanTablolar(sql);
    const izin = izinler(ham);

    for (const kural of KURALLAR) {
      kural.desen.lastIndex = 0;
      for (const m of sql.matchAll(kural.desen)) {
        /* Hedef tablo: ilk dolu yakalama grubu. */
        const hedef = (m[1] || m[2] || '').replace(/^public\./, '');
        /* ⚠️ YENİ TABLO MUAFİYETİ. Aynı migration'da yaratılmış tabloda hiçbir
           DDL kilitlenecek satır bulamaz. Bu muafiyet olmadan denetim gürültüye
           boğulur (ölçüldü: 34 sahte CREATE INDEX bulgusu). */
        if (hedef && yeni.has(hedef)) continue;

        const satir = sql.slice(0, m.index).split('\n').length;
        const kayit = {
          migration: klasor,
          kod: kural.kod,
          baslik: kural.baslik,
          aciklama: kural.aciklama,
          tablo: hedef || '?',
          satir,
          ifade: m[0].replace(/\s+/g, ' ').slice(0, 130),
        };
        if (izin.has(kural.kod)) izinliler.push({ ...kayit, gerekce: izin.get(kural.kod) });
        else if (tabanda(klasor)) devralinan.push(kayit);
        else bulgular.push(kayit);
      }
    }
  }
  return {
    migrationlar: klasorler.length,
    tabandakiler: klasorler.filter(tabanda).length,
    bulgular,      // denetimi KIRAN bulgular (yalnız yeni migration'lar)
    izinliler,     // gerekçesiyle izin verilmiş
    devralinan,    // tabandaki, değiştirilemeyen migration'lardaki desenler
  };
}

/* ─── Doğrudan çalıştırıldığında rapor bas ─── */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { migrationlar, tabandakiler, bulgular, izinliler, devralinan } = denetle();
  console.log(`Denetlenen migration: ${migrationlar}  (devralınan taban: ${tabandakiler})`);
  console.log(`Bulgu: ${bulgular.length}  ·  İzinli: ${izinliler.length}  ·  Tabandaki (kırmaz): ${devralinan.length}\n`);
  for (const b of bulgular) {
    console.log(`⚠️  ${b.migration}`);
    console.log(`    [${b.kod}] ${b.baslik}  ·  tablo: ${b.tablo}  ·  satır ${b.satir}`);
    console.log(`    ${b.ifade}`);
    console.log(`    → ${b.aciklama}`);
    console.log(`    İzin vermek için migration dosyasına: -- lint-izin: ${b.kod} <gerekçe>\n`);
  }
  if (process.argv.includes('--hepsi')) {
    for (const i of izinliler) console.log(`✓  ${i.migration} [${i.kod}] izinli: ${i.gerekce}`);
  }
  process.exit(bulgular.length ? 1 : 0);
}
