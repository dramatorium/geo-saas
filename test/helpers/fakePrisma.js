/**
 * In-memory fake Prisma client for unit tests.
 *
 * The app talks to a single Prisma singleton (`services/db/prisma.js`) which
 * lazily uses `globalThis.__geoPrisma__` if it is already set. `test/setup.js`
 * sets that global to THIS object before any app module is imported, so every
 * service/controller under test transparently runs against this fake — no real
 * Postgres, no flags, no module mocking.
 *
 * It implements the subset of Prisma semantics the code actually relies on:
 *   - conditional `updateMany` returning `{ count }` (atomic transition guards
 *     depend on count === 1),
 *   - `{ increment } / { decrement }` numeric writes,
 *   - nested where operators (`gte`, `gt`, `lt`, `lte`, `not`, `in`, `equals`),
 *   - unique-constraint violations as `{ code: 'P2002' }`,
 *   - callback-form `$transaction` WITH rollback on throw (see below).
 *
 * ⚠️⚠️ GERİ ALMA 08-21'DE EKLENDİ, VE SEBEBİ ÖNEMLİ. Önceden `$transaction(fn)`
 *    yalnız `fn(self)` çağırıyordu; hata fırlatılınca yarım yazımlar KALICI
 *    oluyordu. O hâliyle ARIZA ENJEKSİYONU testleri yazılamazdı: işlem ortasında
 *    patlatınca düzenek, gerçek Postgres'in GERİ ALACAĞI yazımları kalıcı sayar
 *    ve ürün kodu doğru olduğu hâlde "çift kayıt" raporlardı. Yani düzenek
 *    olmayan bir hatayı kanıtlardı.
 *    Artık işlem başında anlık görüntü alınıyor, hata hâlinde geri yükleniyor.
 * ⚠️ ANLIK GÖRÜNTÜ NESNE KİMLİĞİNİ KORUYOR (satır referansları aynı kalıyor):
 *    `clone()` JSON turu yaptığı için görünmez `__seq` alanını düşürüyor ve
 *    sıralama ona bağlı. Bu yüzden satırlar klonlanmıyor, ALANLARI yedekleniyor.
 * ⚠️ SIĞ YEDEK: bir alan iç içe nesne tutuyorsa ve ürün kodu onu YERİNDE
 *    değiştiriyorsa geri alma o değişikliği çözmez. Bu depoda `applyData`
 *    değerleri değiştirmiyor, YENİSİYLE değiştiriyor; desen değişirse burayı
 *    derin yedeğe çevir.
 *
 * ⚠️⚠️ ŞEMAYA BAĞLANDI (2026-08-28). Düzenek eskiden HER `create`de satıra
 *    `createdAt`/`updatedAt` damgalıyordu, yani ŞEMADA OLMAYAN bir kolonu VAR
 *    gibi gösteriyordu. Ölçülen sonuç: `services/studio/deploymentService.js`
 *    `DeploymentVerification` üzerinde `orderBy: { createdAt }` çağırıyordu
 *    (o modelde zaman damgası `checkedAt`), gerçek Prisma
 *    PrismaClientValidationError fırlatıyor ama süit yeşil kalıyordu.
 *    Aynı turda dört sapma birden kapatıldı:
 *      · zaman damgaları TABLO BAZLI: şemada `@default(now())` olan kolonlar
 *        yazılıyor, olmayanlar UYDURULMUYOR,
 *      · `orderBy` şemada olmayan bir kolona verilirse düzenek FIRLATIYOR,
 *      · `NOT`/`AND`/`OR` gerçekten uygulanıyor (`NOT` sessizce AND oluyordu),
 *      · `Json?` kolonuna `where` içinde düz `null` verilirse FIRLATIYOR
 *        (gerçek Prisma `JsonNullableFilter`da düz null kabul etmiyor).
 *    Kolon listesi `prisma/schema.prisma`dan okunuyor; üretilmiş istemciye
 *    bağlanmıyoruz (bkz. `prismaNullSentineliMi` notu: bu yardımcı
 *    `prisma generate` çalışmamış bir ağaçta da koşabilmeli).
 * ⚠️ Sapma nöbetçisi: `test/sahte-prisma-sapmasi.test.js` (sahtede tanımlı her
 *    tablo gerçek istemcide de var + yukarıdaki dört davranış).
 */

import crypto from 'crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SEMA_YOLU = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../prisma/schema.prisma',
);

/**
 * `prisma/schema.prisma` -> Map(istemciAnahtari -> {
 *    ad, kolonlar, jsonNullable, simdiVarsayilanlari, guncellemeDamgasi }).
 *
 * ⚠️ Delege adı kuralı: model adının YALNIZ ilk harfi küçültülür
 *    (`WordPressInstallation` -> `wordPressInstallation`). Prisma'nın kuralı bu;
 *    tamamını küçültmek 2026-08-28'de üretimde 500'e mal oldu.
 * ⚠️ İlişki alanları da "kolon" sayılıyor. Bilinçli: `orderBy` denetimini
 *    YANLIŞ POZİTİF vermeyecek yönde tutmak, eksik yakalamaktan iyi.
 * ⚠️ Şema okunamazsa boş harita dönüyor ve tüm denetimler devre dışı kalıyor
 *    (düzenek, şema dosyası olmayan bir ağaçta testi kırmasın).
 */
function semaModelleri() {
  const cikti = new Map();
  let ham;
  try { ham = readFileSync(SEMA_YOLU, 'utf8'); } catch { return cikti; }
  let aktif = null;
  for (const rawLine of ham.split('\n')) {
    const line = rawLine.replace(/\/\/.*$/, '');
    const model = line.match(/^\s*model\s+(\w+)\s*\{/);
    if (model) {
      aktif = {
        ad: model[1],
        kolonlar: new Set(),
        jsonNullable: new Set(),
        simdiVarsayilanlari: new Set(),
        guncellemeDamgasi: null,
      };
      cikti.set(model[1][0].toLowerCase() + model[1].slice(1), aktif);
      continue;
    }
    if (!aktif) continue;
    if (/^\s*\}/.test(line)) { aktif = null; continue; }
    const alan = line.match(/^\s{2,}(\w+)\s+\S/);
    if (!alan) continue;
    aktif.kolonlar.add(alan[1]);
    /* ⚠️ `Json?` kolonları ayrıca işaretleniyor: `where` içinde onlara düz `null`
       verilmesi gerçek Prisma'da geçersiz (bkz. `jsonNullFiltresiniDenetle`). */
    if (/^\s{2,}\w+\s+Json\?/.test(line)) aktif.jsonNullable.add(alan[1]);
    /* ⚠️ `@default(now())` alanlarının TAMAMI toplanıyor, yalnız `createdAt`
       değil. `DeploymentVerification.checkedAt` tam da bu yüzden boş kalıyordu:
       gerçek Prisma onu yazıyor, düzenek yazmıyordu ve o kolona göre sıralayan
       kod testte "tesadüfen" doğru çalışıyordu. */
    if (/@default\(now\(\)\)/.test(line)) aktif.simdiVarsayilanlari.add(alan[1]);
    // `@updatedAt` taşıyan alanın ADI kaydediliyor: her yazımda Prisma onu tazeliyor.
    if (/@updatedAt\b/.test(line)) aktif.guncellemeDamgasi = alan[1];
  }
  return cikti;
}

const SEMA = semaModelleri();

/** Sahte tablo adına karşılık gelen şema modeli (yoksa null: denetim atlanır). */
function semaModeli(tabloAdi) {
  return SEMA.get(tabloAdi) || null;
}

let seq = 0;
function nextSeq() {
  seq += 1;
  return seq;
}

/**
 * Tarih alanı adı deseni.
 *
 * ⚠️⚠️ TÜRKÇE ADLI TARİH ALANLARI EKSİKTİ (09-05 ölçümü). Desen yalnız
 *    `/(At|Until)$/` iken şemadaki ON BİR `DateTime` kolonu (`baslangic`,
 *    `bitis`, `durdurmaAni`, `kararAni`, `kaynakAlindi`, `kullanildiAn`,
 *    `onaylandiAn`, `planlananAn`, `sonKullanma`, `tarih`, `yayinTarihi`)
 *    testte DİZE olarak dönüyordu. Ürün kodu doğruydu; kusur düzenekteydi.
 * ⚠️ SESSİZ VE TEHLİKELİ: `planlananAn <= new Date()` gibi bir karşılaştırmada
 *    sol taraf dize olunca ilişkisel karşılaştırma iki tarafı da sayıya
 *    çeviriyor, dize `NaN` oluyor ve sonuç HER ZAMAN `false` çıkıyor. Yani
 *    zamanlanmış onay kapısı testte hiç açılmıyor, üretimde açılıyordu.
 * ⚠️ Yeni tarih alanı eklerken adı bu listeye/desene uymuyorsa BURAYI genişlet.
 */
const TARIH_ANAHTARI = /(At|Until|An|Ani|Alindi|Kullanma)$|^(baslangic|bitis|tarih|yayinTarihi)$/;

function clone(row) {
  if (row === null || row === undefined) return row;
  return JSON.parse(JSON.stringify(row, (key, value) => value), (key, value) => {
    /* Revive ISO date strings on known date-ish keys back into Date objects so
       callers comparing `expiresAt <= new Date()` keep working.
       ⚠️ `Until$` DE DAHİL (08-17): desen yalnız `At$` iken `planPaidUntil`
          DİZE olarak dönüyordu ve `instanceof Date` kontrolü sessizce false
          veriyordu. Ürün kodu doğruydu (gerçek Prisma Date döndürür); kusur
          düzenekteydi ve testi yanlış yere baktırıyordu. Yeni tarih alanı
          eklerken adı bu desene uymuyorsa BURAYI da genişlet. */
    if (typeof value === 'string' && TARIH_ANAHTARI.test(key) && /^\d{4}-\d{2}-\d{2}T/.test(value)) {
      return new Date(value);
    }
    return value;
  });
}

/**
 * `equals` karşılaştırması — DİZİLER YAPISAL, skalerler kimlik.
 *
 * ⚠️⚠️ NEDEN GEREKLİ. Ürün kodunda "oku-değiştir-yaz yarışını kes" deseni
 *    beklenen ESKİ diziyi `where`e koyuyor (`totpBackupCodes: { equals: eski }`,
 *    bkz. `services/auth/ikiAsamali.js`). Düzenek `===` kullanınca iki farklı
 *    kopya asla eşleşmiyordu, yani `updateMany` her zaman `count:0` dönüyordu
 *    ve o dal gerçek Postgres'te ÇALIŞTIĞI hâlde testte "kod geçersiz" gibi
 *    görünüyordu. Kusur üründe değil düzenekteydi; düzeltilmeseydi tek
 *    kullanımlık yedek kod davranışı test EDİLEMEZ kalırdı.
 * ⚠️ Sıra önemli: Prisma da `String[]` eşitliğinde sırayı sayıyor.
 */
function esitMi(a, b) {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((deger, i) => esitMi(deger, b[i]));
  }
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  return a === b;
}

/** Satırda hiç yazılmamış kolon Postgres'te NULL'dur; karşılaştırmada öyle sayılıyor. */
function bosMu(rowValue) {
  return rowValue === null || rowValue === undefined;
}

/** Evaluate one field condition (scalar equality or nested operator object). */
function matchField(rowValue, condition) {
  /* ⚠️ `undefined` KOŞUL = "koşul verilmedi" (gerçek Prisma onu YOK SAYIYOR).
     Düzenek eskiden `rowValue === undefined` karşılaştırması yapıyordu, yani
     yanlışlıkla `undefined` geçen bir filtre üründe hiçbir şeyi süzmezken
     testte HER ŞEYİ süzüyordu. */
  if (condition === undefined) return true;
  /* ⚠️ `Prisma.DbNull` / `JsonNull` / `AnyNull` sentinelleri OKUMA yolunda da
     NULL demek (2026-08-28). Eskiden yalnız YAZMA yolunda çözülüyorlardı;
     `{ not: Prisma.DbNull }` filtresi sentinel NESNESİYLE karşılaştırıldığı
     için NULL satırları da "null değil" sayıyordu, yani doğru yazılmış Prisma
     kodunu düzenek yanlış ölçüyordu. */
  if (prismaNullSentineliMi(condition)) return bosMu(rowValue);
  if (condition === null) return bosMu(rowValue);
  if (typeof condition === 'object' && !(condition instanceof Date)) {
    return Object.entries(condition).every(([op, hamOperand]) => {
      const operand = prismaNullSentineliMi(hamOperand) ? null : hamOperand;
      switch (op) {
        case 'equals': return operand === null ? bosMu(rowValue) : esitMi(rowValue, operand);
        case 'not': return operand === null ? !bosMu(rowValue) : !esitMi(rowValue, operand);
        /* ⚠️⚠️ NULL KARŞILAŞTIRMASI SQL ANLAMBİLİMİYLE: `NULL <= x` SQL'de NULL
           döner, yani satır ELENİR. JavaScript'te `null <= tarih` ise `true`
           (null sayıya 0'a çevriliyor) ve bu SESSİZ bir sapma üretiyordu:
           ölçüldü (2026-10-02, kredi yenileyici) `krediYenilemeAt: null` olan
           ücretsiz hesaplar "dönemi gelmiş" sayılıp yenileme listesine
           giriyordu. Üretimde eleniyor, testte geçiyordu; yani nöbetçi yanlış
           davranışı doğrulardı. `notIn` dalında aynı ders zaten yazılı. */
        case 'gt': return !bosMu(rowValue) && rowValue > operand;
        case 'gte': return !bosMu(rowValue) && rowValue >= operand;
        case 'lt': return !bosMu(rowValue) && rowValue < operand;
        case 'lte': return !bosMu(rowValue) && rowValue <= operand;
        /* ⚠️ `contains`: Prisma'nın dize içinde arama operatörü. Düzenek bunu
           desteklemiyordu ve kullanan ilk sorgu (kredi defterindeki dönem izi)
           "unsupported where operator" ile patladı. Varsayılan büyük/küçük
           harf DUYARLI, Prisma'daki gibi. */
        case 'contains':
          return typeof rowValue === 'string' && typeof operand === 'string'
            && rowValue.includes(operand);
        case 'in': return Array.isArray(operand) && operand.includes(rowValue);
        /* ⚠️ `notIn` GERÇEK PRISMA/SQL ANLAMBİLİMİYLE: `NULL NOT IN (...)` SQL'de
           NULL döner, yani satır ELENİR. Düzenek bunu "eşleşmiyorsa dahil et"
           diye yazsaydı, üretimde elenen satırları testte GEÇİRİR ve null-güvenli
           yazılmamış bir sorgu testte doğru görünürdü. Gerçek veritabanında
           ölçüldü (2026-09-07): 44 satırın 44'ü düz `NOT IN` ile düşüyordu. */
        case 'notIn':
          if (bosMu(rowValue)) return false;
          return Array.isArray(operand) && !operand.includes(rowValue);
        default: throw new Error(`fakePrisma: unsupported where operator "${op}"`);
      }
    });
  }
  if (condition instanceof Date) return rowValue instanceof Date && rowValue.getTime() === condition.getTime();
  return rowValue === condition;
}

/**
 * `select` uygulaması — gerçek Prisma gibi SADECE istenen alanları döndürür.
 *
 * ⚠️⚠️ NEDEN GEREKLİ (08-20 denetim bulgusu). Düzenek `select`i HİÇ
 *    uygulamıyordu ve satırın tamamını döndürüyordu, yani "çağıran alanı
 *    seçmeyi unuttu" sınıfının TAMAMI testte görünmezdi. Ölçüldü:
 *    `googleAuthController`ın select'inden `totpEnabled` düşürülünce
 *    `POST /google/2fa` hiçbir kod olmadan token üretiyor ve tüm süit yeşil
 *    kalıyordu. Bu, deponun 4 numaralı tekrar eden hata sınıfı (eksik alan →
 *    `undefined`) ve kimlik kodunda fail-open demek.
 * ⚠️⚠️ İÇ İÇE SEÇİM (`{ metrics: { select: … } }`) ALANIN TAMAMINI GEÇİRİYOR,
 *    ELEMİYOR. Gerçek Prisma orada da alan eleme yapıyor; düzenek yapmıyor,
 *    yani iç içe seçimde ÜST KÜME dönüyor. Bilinçli: elemek, ilişki alanlarını
 *    (`tenant.metrics` gibi) `undefined` bırakıp var olmayan bir ürün hatası
 *    üretirdi (ölçüldü: admin genel bakış `latestCompleteMetric` null alıp
 *    patladı). Yakalamak istediğimiz sınıf SKALER alan eksikliği; iç içe eleme
 *    ihtiyacı doğarsa burası genişletilir, ama sessizce YANLIŞ veri döndürmez.
 */
function selectUygula(row, select) {
  if (!row || !select || typeof select !== 'object') return row;
  const anahtarlar = Object.keys(select).filter((k) => select[k] === true || (select[k] && typeof select[k] === 'object'));
  if (!anahtarlar.length) return row;
  const out = {};
  for (const k of anahtarlar) if (k in row) out[k] = row[k];
  return out;
}

/**
 * `where` değerlendirmesi.
 *
 * ⚠️⚠️ `NOT` / `AND` / `OR` GERÇEKTEN UYGULANIYOR (2026-08-28). Öncesinde bu
 *    anahtarlar aşağıdaki "bileşik benzersiz kısayolu" dalına düşüyordu ve
 *    sessizce AND gibi yorumlanıyordu, yani `NOT` ifadesinin ANLAMI TERSİNE
 *    dönüyordu. Ölçülen sonuç: `impactService.findDeploymentsReadyForImpact`
 *    baseline'ı OLAN değil OLMAYAN satırları getiriyordu, ürün kodundaki
 *    ikinci savunma onları eliyordu ve fonksiyon testte HER ZAMAN boş dizi
 *    dönüyordu; olumlu davranış hiç sınanmamıştı. Bu, sessizce YANLIŞ cevap
 *    veren en tehlikeli düzenek biçimi: test yeşil, ürün ölçmüyor.
 * ⚠️ `NOT: [a, b]` = "hiçbiri doğru değil" (Prisma semantiği: NOT a AND NOT b).
 */
function matchWhere(row, where = {}) {
  return Object.entries(where).every(([field, condition]) => {
    if (field === 'NOT') {
      const kosullar = Array.isArray(condition) ? condition : [condition];
      return kosullar.every((k) => !matchWhere(row, k));
    }
    if (field === 'AND') {
      const kosullar = Array.isArray(condition) ? condition : [condition];
      return kosullar.every((k) => matchWhere(row, k));
    }
    if (field === 'OR') {
      const kosullar = Array.isArray(condition) ? condition : [condition];
      return kosullar.some((k) => matchWhere(row, k));
    }
    if (
      row[field] === undefined
      && condition
      && typeof condition === 'object'
      && !(condition instanceof Date)
      && Object.keys(condition).every((key) => key in row)
    ) {
      return Object.entries(condition).every(([key, value]) => matchField(row[key], value));
    }
    return matchField(row[field], condition);
  });
}

/**
 * Prisma'nın JSON null sentinelleri (`Prisma.DbNull` / `JsonNull` / `AnyNull`).
 *
 * ⚠️ NEDEN BURADA: `Json?` kolonuna düz `null` yazmak GERÇEK Prisma'da
 *    PrismaClientValidationError (500) veriyor, doğru yazım `Prisma.DbNull`.
 *    Sahte istemci sentineli tanımasaydı o nesneyi satıra AYNEN yazardı ve testler
 *    `queryWeights === null` beklerken bir sentinel nesnesi görürdü, yani doğru
 *    yazılmış kodu cezalandırırdık. Sentinel = NULL kabul ediliyor.
 * ⚠️ Kimlik yerine `String(value)` ile tanınıyor: bu yardımcı bilerek
 *    `@prisma/client`e bağlanmıyor (üretilmiş istemci olmadan da koşabilmeli) ve
 *    `String(Prisma.DbNull)` her sürümde 'Prisma.DbNull' veriyor (ölçüldü).
 *    Düz nesnede `String({})` = '[object Object]', yani yanlış eşleşme yok.
 */
function prismaNullSentineliMi(value) {
  return Boolean(value)
    && typeof value === 'object'
    && /^Prisma\.(Db|Json|Any)Null$/.test(String(value));
}

/**
 * `Json?` kolonuna DÜZ `null` FİLTRESİ gerçek Prisma'da GEÇERSİZ.
 *
 * ⚠️⚠️ NEDEN FIRLATIYOR (2026-08-28). Üretilen sözleşme:
 *    `JsonNullableFilter.equals/not` yalnız
 *    `InputJsonValue | JsonFieldRefInput | JsonNullValueFilter` kabul ediyor;
 *    düz `null` YOK (karşılaştırma: `StringNullableFilter` düz null'u açıkça
 *    kabul ediyor). Yani `where: { impactBaseline: null }` üretimde
 *    PrismaClientValidationError veriyor ve o kod yolu HİÇ koşmuyor.
 *    Düzenek bunu sessizce kabul ettiği sürece sınıf yalnız statik taramayla
 *    (`test/prisma-json-null.test.js`) yakalanabiliyordu; artık DAVRANIŞSAL
 *    olarak da yakalanıyor.
 * ⚠️ Doğru yazım `Prisma.DbNull` / `Prisma.JsonNull` / `Prisma.AnyNull`;
 *    sentineller `prismaNullSentineliMi` ile tanınıp NULL sayılıyor.
 * ⚠️ Model bilinmiyorsa (şema okunamadı, tablo şemada yok) denetim ATLANIYOR.
 */
function jsonNullFiltresiniDenetle(model, field, condition) {
  if (!model || !model.jsonNullable.has(field)) return;
  const duzNull = condition === null
    || (
      condition
      && typeof condition === 'object'
      && !(condition instanceof Date)
      && !prismaNullSentineliMi(condition)
      && ('equals' in condition || 'not' in condition)
      && (condition.equals === null || condition.not === null)
    );
  if (!duzNull) return;
  throw new Error(
    `fakePrisma: ${model.ad}.${field} bir \`Json?\` kolonu; \`where\` içinde düz `
    + '`null` kullanılamaz. Gerçek Prisma burada PrismaClientValidationError '
    + 'fırlatır. Doğru yazım: `{ not: Prisma.DbNull }` / `{ equals: Prisma.DbNull }`.',
  );
}

/**
 * Sorgu başına BİR KEZ koşan `where` sözleşme denetimi.
 *
 * ⚠️⚠️ SATIR BAŞINA DEĞİL, SORGU BAŞINA. İlk yazımda denetim `matchWhere`
 *    içindeydi ve tablo BOŞKEN hiç çalışmıyordu (`rows.filter` geri çağrıyı hiç
 *    çağırmıyor). Gerçek Prisma sorguyu satırlara bakmadan doğruluyor; boş
 *    tabloda sessiz kalan bir denetim, kusurun en sık görüldüğü yerde (yeni
 *    kurulmuş bir kiracı, temiz bir test) tam olarak kör kalırdı.
 */
function whereDenetle(where, model) {
  if (!model || !where || typeof where !== 'object') return;
  for (const [field, condition] of Object.entries(where)) {
    if (field === 'NOT' || field === 'AND' || field === 'OR') {
      for (const alt of (Array.isArray(condition) ? condition : [condition])) {
        whereDenetle(alt, model);
      }
      continue;
    }
    jsonNullFiltresiniDenetle(model, field, condition);
  }
}

/** Apply a Prisma `data` object to a stored row in place. */
function applyData(row, data) {
  for (const [field, value] of Object.entries(data)) {
    if (prismaNullSentineliMi(value)) { row[field] = null; continue; }
    if (value && typeof value === 'object' && !(value instanceof Date)) {
      if ('increment' in value) { row[field] = (row[field] || 0) + value.increment; continue; }
      if ('decrement' in value) { row[field] = (row[field] || 0) - value.decrement; continue; }
      if ('set' in value) { row[field] = value.set; continue; }
    }
    row[field] = value;
  }
}

/**
 * Şemada `@default(now())` olan kolonları (+ `@updatedAt`) satıra yazar.
 *
 * ⚠️⚠️ TABLO BAZLI, KOŞULSUZ DEĞİL (2026-08-28). Eskiden her satıra
 *    `createdAt`/`updatedAt` yazılıyordu; şemada o kolonu OLMAYAN 30 tabloda bu,
 *    var olmayan bir kolonu var gibi gösteriyordu ve o kolona `orderBy` veren
 *    üretim kodu testte sorunsuz koşup canlıda 500 veriyordu.
 * ⚠️ Aynı düzeltmenin İKİNCİ yarısı: şemada VAR olup düzenekte yazılmayan zaman
 *    damgaları da dolduruluyor (`checkedAt`, `receivedAt`, `scannedAt` ...).
 *    Yoksa doğru kolona göre sıralayan kod da boş değer üzerinde çalışır ve
 *    sıralama `__seq` yedeğine düşüp "tesadüfen doğru" görünürdü.
 * ⚠️ Model şemada bulunamazsa ESKİ davranış (createdAt/updatedAt damgala)
 *    sürüyor: tanınmayan tabloyu `test/sahte-prisma-sapmasi.test.js` ayrıca
 *    sayıyor, burada sessizce satır bozmak istemiyoruz.
 */
function zamanDamgalariniYaz(tabloAdi, row, now) {
  const model = semaModeli(tabloAdi);
  if (!model) {
    if (row.createdAt === undefined) row.createdAt = now;
    if (row.updatedAt === undefined) row.updatedAt = now;
    return;
  }
  for (const alan of model.simdiVarsayilanlari) {
    if (row[alan] === undefined) row[alan] = now;
  }
  const damga = model.guncellemeDamgasi;
  if (damga && row[damga] === undefined) row[damga] = now;
}

/** Yazma sonrası `@updatedAt` alanını tazeler (şemada varsa). */
function guncellemeDamgasiniYaz(tabloAdi, row) {
  const model = semaModeli(tabloAdi);
  if (!model) { row.updatedAt = new Date(); return; }
  if (model.guncellemeDamgasi) row[model.guncellemeDamgasi] = new Date();
}

class Table {
  constructor(name, { unique = [], composite = [], defaults = {} } = {}) {
    this.name = name;
    this.unique = unique; // list of field names that must be globally unique
    /* Prisma'daki `@@unique([a, b])` kısıtları: alan adı DİZİLERİ listesi.
       ⚠️ ŞART, süs değil: bu depoda iki güvenlik garantisi doğrudan bileşik
          tekilliğe dayanıyor —
            ConnectorNonce  @@unique([installationId, nonce])  → replay koruması
            ContentRevision @@unique([documentId, revisionNumber]) → yarış guard'ı
          Sahte istemci bunları uygulamasaydı "ikinci yazıcı P2002 alır" diyen
          test YEŞİL geçemez, daha kötüsü "aynı nonce iki kez kabul edilmez"
          testi sahte bir başarı üretirdi. */
    this.composite = composite;
    this.defaults = defaults; // schema-level @default values Prisma would apply
    this.rows = [];
  }

  _model() { return semaModeli(this.name); }

  /** Sorgu başında koşan `where` sözleşme denetimi (satır sayısından bağımsız). */
  _whereDogrula(where) { whereDenetle(where, this._model()); }

  _checkUnique(candidate, ignoreRow = null) {
    for (const field of this.unique) {
      if (candidate[field] === undefined || candidate[field] === null) continue;
      const clash = this.rows.some((r) => r !== ignoreRow && r[field] === candidate[field]);
      if (clash) {
        const err = new Error(`Unique constraint failed on ${this.name}.${field}`);
        err.code = 'P2002';
        err.meta = { target: [field] };
        throw err;
      }
    }
    for (const fields of this.composite) {
      // Postgres'te NULL içeren satır bileşik kısıtı ihlal ETMEZ (NULL kendine
      // eşit değildir). Aynı davranışı taklit ediyoruz, yoksa nullable bir
      // bileşenin iki kez boş kalması yanlışlıkla çakışma sayılırdı.
      if (fields.some((field) => candidate[field] === undefined || candidate[field] === null)) continue;
      const clash = this.rows.some(
        (r) => r !== ignoreRow && fields.every((field) => r[field] === candidate[field])
      );
      if (clash) {
        const err = new Error(`Unique constraint failed on ${this.name}.(${fields.join(',')})`);
        err.code = 'P2002';
        err.meta = { target: [...fields] };
        throw err;
      }
    }
  }

  /**
   * `orderBy` anahtarlarını ŞEMAYA karşı doğrular.
   *
   * ⚠️⚠️ NEDEN FIRLATIYOR (2026-08-28). Gerçek Prisma var olmayan bir kolona
   *    `orderBy` verilince PrismaClientValidationError fırlatıyor; düzenek ise
   *    `undefined < undefined` karşılaştırıp `__seq` yedeğine düşüyor ve
   *    sıralama "tesadüfen doğru" görünüyordu. Yani ürünü düşüren bir yazım
   *    testte hiçbir iz bırakmıyordu (`DeploymentVerification.createdAt`,
   *    etki ölçümünün altı kod yolu). Fırlatmak, düzeneğin gerçeğe en yakın
   *    davranışı.
   * ⚠️ Yalnız İLK anahtar sıralama için kullanılıyor (eski davranış korundu,
   *    bkz. `services/maintenance/retention.js` notu) ama TÜM anahtarlar
   *    doğrulanıyor: ikinci anahtardaki yazım hatası da üretimde 500 demek.
   */
  _orderByDogrula(orderBy) {
    const model = semaModeli(this.name);
    if (!model || !model.kolonlar.size) return;
    for (const madde of (Array.isArray(orderBy) ? orderBy : [orderBy])) {
      if (!madde || typeof madde !== 'object') continue;
      for (const alan of Object.keys(madde)) {
        if (model.kolonlar.has(alan)) continue;
        throw new Error(
          `fakePrisma: ${model.ad} modelinde "${alan}" kolonu YOK (orderBy). `
          + 'Gerçek Prisma burada PrismaClientValidationError fırlatır; '
          + 'sorguyu şemadaki kolon adıyla düzelt.',
        );
      }
    }
  }

  _order(rows, orderBy) {
    if (!orderBy) return rows;
    this._orderByDogrula(orderBy);
    const [field, dir] = Array.isArray(orderBy)
      ? [Object.keys(orderBy[0])[0], Object.values(orderBy[0])[0]]
      : [Object.keys(orderBy)[0], Object.values(orderBy)[0]];
    const sorted = [...rows].sort((a, b) => {
      const av = a[field]; const bv = b[field];
      let cmp = av < bv ? -1 : av > bv ? 1 : 0;
      if (cmp === 0) cmp = a.__seq - b.__seq; // stable tiebreak by insertion order
      return dir === 'desc' ? -cmp : cmp;
    });
    return sorted;
  }

  async create({ data }) {
    const row = { ...data };
    // create yolu applyData'dan geçmiyor; JSON null sentineli burada da NULL olmalı.
    for (const [field, value] of Object.entries(row)) {
      if (prismaNullSentineliMi(value)) row[field] = null;
    }
    for (const [field, value] of Object.entries(this.defaults)) {
      if (row[field] === undefined) row[field] = value;
    }
    if (row.id === undefined) row.id = `${this.name}_${crypto.randomUUID()}`;
    zamanDamgalariniYaz(this.name, row, new Date());
    Object.defineProperty(row, '__seq', { value: nextSeq(), enumerable: false });
    this._checkUnique(row);
    this.rows.push(row);
    return clone(row);
  }

  async findUnique({ where, select } = {}) {
    this._whereDogrula(where);
    const row = this.rows.find((r) => matchWhere(r, where));
    return row ? selectUygula(clone(row), select) : null;
  }

  async findFirst({ where = {}, orderBy, select } = {}) {
    this._whereDogrula(where);
    const matched = this._order(this.rows.filter((r) => matchWhere(r, where)), orderBy);
    return matched.length ? selectUygula(clone(matched[0]), select) : null;
  }

  async findMany({ where = {}, orderBy, take, skip, select } = {}) {
    this._whereDogrula(where);
    let matched = this._order(this.rows.filter((r) => matchWhere(r, where)), orderBy);
    if (typeof skip === 'number') matched = matched.slice(skip);
    if (typeof take === 'number') matched = matched.slice(0, take);
    return matched.map((r) => selectUygula(clone(r), select));
  }

  async update({ where, data }) {
    this._whereDogrula(where);
    const row = this.rows.find((r) => matchWhere(r, where));
    if (!row) {
      const err = new Error(`No ${this.name} record found for update`);
      err.code = 'P2025';
      throw err;
    }
    const preview = { ...row };
    applyData(preview, data);
    this._checkUnique(preview, row);
    applyData(row, data);
    guncellemeDamgasiniYaz(this.name, row);
    return clone(row);
  }

  async updateMany({ where = {}, data }) {
    this._whereDogrula(where);
    const matched = this.rows.filter((r) => matchWhere(r, where));
    matched.forEach((row) => { applyData(row, data); guncellemeDamgasiniYaz(this.name, row); });
    return { count: matched.length };
  }

  async upsert({ where, create, update }) {
    this._whereDogrula(where);
    const row = this.rows.find((candidate) => matchWhere(candidate, where));
    if (row) return this.update({ where: { id: row.id }, data: update });
    return this.create({ data: create });
  }

  async delete({ where }) {
    this._whereDogrula(where);
    const idx = this.rows.findIndex((r) => matchWhere(r, where));
    if (idx === -1) {
      const err = new Error(`No ${this.name} record found for delete`);
      err.code = 'P2025';
      throw err;
    }
    const [removed] = this.rows.splice(idx, 1);
    return clone(removed);
  }

  async deleteMany({ where = {} } = {}) {
    this._whereDogrula(where);
    const before = this.rows.length;
    this.rows = this.rows.filter((row) => !matchWhere(row, where));
    return { count: before - this.rows.length };
  }

  async count({ where = {} } = {}) {
    this._whereDogrula(where);
    return this.rows.filter((r) => matchWhere(r, where)).length;
  }

  async groupBy({ by = [], where = {}, _count } = {}) {
    this._whereDogrula(where);
    const groups = new Map();
    for (const row of this.rows.filter((candidate) => matchWhere(candidate, where))) {
      const key = JSON.stringify(by.map((field) => row[field]));
      const group = groups.get(key) || { rows: [], values: Object.fromEntries(by.map((field) => [field, row[field]])) };
      group.rows.push(row);
      groups.set(key, group);
    }
    return [...groups.values()].map((group) => ({
      ...group.values,
      ...(_count ? { _count: { _all: group.rows.length } } : {}),
    }));
  }
}

const TABLES = {
  /* ⚠️ Prompt omurgası (aşama A). `promptMeasurement` BİLEŞİK benzersiz anahtarla
     upsert ediliyor (`metricId_promptId`); `matchWhere` bu formu zaten çözüyor
     (satırda olmayan alan + koşulun tüm anahtarları satırda varsa alan alan
     karşılaştırıyor). Buraya kaydedilmezse testler "table undefined" der. */
  promptCluster: { unique: ['id'] },
  trackedPrompt: { unique: ['id'], composite: [['tenantId', 'textHash']], defaults: { clusterId: null, sourceDetail: null, funnelStage: null, commercialIntent: null, provenance: 'SYNTHETIC', trackingState: 'TRACKED' } },
  promptIntentClassification: { unique: ['id'], defaults: { evidence: null, version: 1 } },
  promptMeasurement: { unique: ['id'], composite: [['metricId', 'promptId']], defaults: { competitorHits: {}, engineIds: [] } },
  /* ⚠️⚠️ `krediBakiyesi` VARSAYILANI ŞEMADAKİNDEN FARKLI (2026-10-02, kredi
     sistemi). Şemada 0; burada bol bir değer çünkü yüzlerce test kredi
     sistemiyle HİÇ ilgilenmiyor, yalnız kota/kapı mantığını ölçüyor ve
     hepsine elle kredi yüklemek o testlerin konusunu bulandırırdı.
     Gerçek hayatta bakiye sıfır kalmıyor: workspace açılırken paketin kredisi
     yükleniyor (`services/billing/krediYenileme.js` → `krediBasla`).
     ⚠️ KREDİ DAVRANIŞINI ÖLÇEN TEST BU VARSAYILANA GÜVENMEMELİ: bakiyeyi
        açıkça yazsın (`__seed('workspace', [{ ..., krediBakiyesi: 0 }])`).
        `test/kredi-rezervasyonu.test.js` tam bunu yapıyor. */
  workspace: {
    unique: ['id'],
    defaults: {
      plan: 'FREE', planPaidUntil: null, planSource: 'MANUAL',
      krediBakiyesi: 100000, krediYenilemeAt: null,
      krediOtomatikAlim: false, krediOtomatikPaketId: null, krediOtomatikAylikTavan: 1,
    },
  },
  krediHareketi: { unique: ['id'], defaults: { operation: null, reservationId: null, paymentId: null, tenantId: null } },
  workspaceInvite: { unique: ['id', 'tokenHash'], defaults: { email: null, acceptedAt: null, invitedById: null, role: 'CLIENT' } },
  /* ⚠️ `googleSub` HEM unique HEM default (08-19, Google ile giriş):
     `googleHesabiCoz` ilk olarak `findUnique({ where: { googleSub } })`
     çağırıyor. Unique listesinde olmasa bu sorgu hiç çalışmaz; varsayılan
     olmasa da parolayla açılmış eski satırlar `undefined` taşır ve
     `googleSub: null` araması onları YANLIŞLIKLA eşleştirebilirdi.
     `password` varsayılanı da aynı sebeple: kolon artık nullable. */
  user: {
    unique: ['id', 'email', 'googleSub', 'username'],
    /* ⚠️ `hosgeldin*` varsayılanları ŞART: sahiplenme `where: { hosgeldinGonderildiAt: null, ... }`
       ile yapılıyor; varsayılansız satırda alan `undefined` kalır ve eşleşmez. */
    defaults: { emailVerifiedAt: null, sessionVersion: 0, password: null, googleSub: null, hosgeldinGonderildiAt: null, hosgeldinSahiplenildiAt: null, hosgeldinDenemeSayisi: 0, bannedAt: null },
  },
  tenant: { unique: ['id', 'slug'], composite: [['workspaceId', 'url']], defaults: { isActive: true, siteContentHash: null, siteContentState: null, siteContentScannedAt: null, siteContentChangedAt: null, siteContentBlockReason: null, siteContentBlockDetail: null, siteContentBlockAt: null, siteContentBlockHash: null } },
  /* ⚠️ `consumeFailedAt`/`consumeFailReason` VARSAYILANI ŞART: bekleyen borç
     taraması `where: { consumeFailedAt: { not: null } }` ile süzüyor ve bu sahte
     istemcide `not` operatörü ham karşılaştırma yapıyor (`undefined !== null` =
     TRUE). Varsayılan olmasa damgasız her rezervasyon "borçlu" görünür ve
     süpürme onları yanlışlıkla CONSUMED yazardı. */
  usageReservation: { unique: ['id', 'jobTrackerId'], defaults: { status: 'RESERVED', consumedAt: null, releasedAt: null, releaseReason: null, jobTrackerId: null, queueJobId: null, tenantId: null, consumeFailedAt: null, consumeFailReason: null } },
  usageEvent: { unique: ['id', 'reservationId'] },
  /* ⚠️ LLM maliyet kaydı (Faz 1). Varsayılanlar EKSİKSİZ: retention ve toplam
     sorguları `{ not: null }` ile süzüyor ve bu sahte istemcide `not` ham
     karşılaştırma yapıyor (`undefined !== null` = TRUE). Varsayılansız her
     satır "maliyeti hesaplanmış" görünürdü. */
  strategyDocument: {
    unique: ['id'],
    defaults: {
      govde: null, kaynakUrl: null, kaynakAlindi: null, guven: 'BILINMIYOR',
      dogrulama: 'DOGRULANMADI', kilitli: false, surum: 1,
      onaylayanId: null, onaylandiAn: null,
    },
  },
  /* ⚠️ `@@unique([kaynakId, hedefId, tur])` şemada var: aynı iki kayıt
     arasında aynı türde İKİ bağ olamaz. Sahtede kayıtlı olmasaydı o kısıt
     hiç sınanamazdı (bkz. test/sahte-prisma-sapmasi.test.js dersi). */
  strategyLink: {
    unique: ['id'],
    composite: [['kaynakId', 'hedefId', 'tur']],
    defaults: { durum: 'ONERILEN', kaynakKosumId: null, onaylayanId: null, onaylandiAn: null },
  },
  /* ⚠️ `@@unique([tenantId, kaynak, kaynakId])` şemada var: aynı kaynak iki kez
     indekslenemez. Bileşik kısıt sahtede kayıtlı olmasaydı, indeks tazeleme
     yarışı süitte hiç sınanamazdı. */
  ugcIstegi: {
    unique: ['id'],
    defaults: { saglayici: 'mock', gercekVideo: false, tarif: null, dosyaAdresi: null, durum: 'TASLAK', maliyetMikroUsd: null },
  },
  influencerKampanyasi: {
    unique: ['id'],
    defaults: { hedef: null, platform: null, butceMikroUsd: null, reklamAciklamasi: null, durum: 'TASLAK' },
  },
  influencerCreator: {
    unique: ['id'],
    defaults: { profilAdresi: null, notlar: null, kaynak: 'KULLANICI_GIRDI' },
  },
  sosyalGonderi: {
    unique: ['id'],
    defaults: {
      durum: 'TASLAK', hedef: null, baslik: null, aciklama: null,
      kuralRaporu: null, kuralSurumu: null, yayinAdresi: null,
      elleYayinAni: null, beyanEdenId: null, onaylayanId: null, onaylandiAn: null,
    },
  },
  /* ⚠️ Sayfa değişikliği defteri (kod ajanı, 09-06). VARSAYILANLAR EKSİKSİZ ve
     bu şart: özet sorgusu `OR: [{ oncesi: null }, { oncesi: '' }]`, tekilleştirme
     ise `secici: null` ile süzüyor. Bu sahte istemcide tanımsız alan `null` ile
     ham karşılaştırılıyor (`undefined !== null` = TRUE), yani varsayılansız her
     satır "önceki hâli var" görünür ve geri alınamayan değişiklik sayacı
     sessizce 0 kalırdı. */
  sayfaDegisikligi: {
    unique: ['id'],
    defaults: {
      durum: 'ONERILDI', secici: null, oncesi: null, sonrasi: null, gerekce: null,
      uygulananAn: null, dogrulananAn: null, geriAlinanAn: null,
      onaylayanId: null, reddedenId: null, geriAlanId: null,
      sayfaUrlKey: null, hataMesaji: null,
    },
  },
  agentWallet: {
    unique: ['id', 'workspaceId'],
    defaults: {
      gunlukTavanMikroUsd: null, aylikTavanMikroUsd: null,
      durduruldu: false, durdurmaGerekcesi: null, durduranId: null,
      durdurmaAni: null, bilinmeyenMaliyet: 'UYAR',
    },
  },
  knowledgeChunk: {
    unique: ['id'],
    composite: [['tenantId', 'kaynak', 'kaynakId']],
    defaults: { baslik: null },
  },
  strategyRevision: {
    unique: ['id'],
    composite: [['belgeId', 'surum']],
    defaults: { govde: null, degistirenId: null },
  },
  ajanOnayi: {
    unique: ['id'],
    defaults: {
      durum: 'BEKLIYOR', tenantId: null, workspaceId: null, gerekce: null,
      onerilenDegisiklik: null, riskNotu: null, tahminiMaliyetMikroUsd: null,
      planlananAn: null, karariVerenId: null, kararAni: null, redGerekcesi: null,
      kullanildiAn: null, kosumId: null,
    },
  },
  agentRun: {
    unique: ['id'],
    defaults: {
      durum: 'PENDING', tenantId: null, workspaceId: null, girdi: null,
      maliyetMikroUsd: null, cagriSayisi: 0, butceOlculemedi: false,
      butceAsildi: false, hataKodu: null, hataMesaji: null, bitis: null,
    },
  },
  llmCall: {
    unique: ['id'],
    defaults: {
      izlemId: null, workspaceId: null, tenantId: null, model: null,
      promptAdi: null, promptSurumu: null,
      grounding: false, girdiJeton: null, ciktiJeton: null, toplamJeton: null,
      dusunceJeton: null,
      jetonKaynagi: 'yok', maliyetMikroUsd: null, fiyatDurumu: 'JETON_YOK',
      basarili: true, hataKodu: null, sureMs: 0,
    },
  },
  /* ⚠️⚠️ SAHTEDE HİÇ OLMAYAN MODEL, SAPMA ALARMINI DA SUSTURUYORDU
     (2026-08-22 ikinci tur denetimi). Nöbetçi "sahtede tanımlı modeller"
     üzerinde geziyordu, yani şemada `@unique` taşıyıp burada hiç bulunmayan
     bir model SIFIR test üretiyor ve SIFIR alarm veriyordu. Aşağıdaki üçü
     üretimde OKU-SONRA-YAZ yarışı yapıyor ve doğruluğu tamamen DB kısıtına
     dayanıyor:
       · `blogYazisi.dilim`   -> `blogController` findUnique + create
       · `blockedEmailDomain` -> `junkCleanup` upsert
       · `wordPressInstallation.instanceId` -> connector kurulumu
     Buraya eklenmeleri, o yarışların süitte GERÇEKTEN sınanabilmesi demek. */
  blogYazisi: { unique: ['id', 'dilim'] },
  blockedEmailDomain: { unique: ['id', 'domain'] },
  /* ⚠️ `ip` TEKİL: `ipleriYasakla` aynı IP'yi ikinci kez yasaklarken `upsert`
     ediyor ve tekillik olmadan kopya satır üretirdi ("hangisi geçerli"). */
  bannedIp: { unique: ['id', 'ip'], defaults: { reason: null, userId: null, createdById: null } },
  /* ⚠️⚠️ BÜYÜK `P`, TEK GİRDİ (2026-08-28). Burada AYRICA `wordpressInstallation`
     (küçük `p`) diye HAYALET bir tablo vardı ve `services/wordpress/connector.js`
     tam da o yanlış adı çağırıyordu. Üretilen istemcide o delege YOK, yani
     makbuz ucu canlıda her çağrıda 500 veriyordu ama süit yeşildi: sahte istemci
     ürünün hatasını "gerçekmiş gibi" karşılıyordu. Hayalet girdi kaldırıldı,
     varsayılanları doğru ada taşındı. Nöbetçi: `test/sahte-prisma-sapmasi.test.js`
     ("sahtede tanımlı her tablo gerçek istemcide de VAR"). */
  wordPressInstallation: {
    unique: ['id', 'instanceId'],
    defaults: {
      pluginVersion: null,
      wordpressVersion: null,
      phpVersion: null,
      lastReceiptAt: null,
    },
  },
  /* ⚠️ Changelog (`GuncellemeKaydi`) sahtede HİÇ tanımlı değildi, yani
     `controllers/guncellemeController.js` için DAVRANIŞ testi yazmak imkânsızdı
     ve `test/guncelleme-paneli.test.js` yalnız kaynak metnini regex'liyordu.
     Sonuç: yutulan Prisma hataları ve tavansız listeler ölçülmüyordu. */
  guncellemeKaydi: { unique: ['id'], defaults: { durum: 'TASLAK', olusturan: null } },
  payment: { unique: ['id', 'providerRef'], defaults: { status: 'PENDING', currency: 'TRY', planGranted: null, paidAt: null, billingSnapshot: null } },
  /* ⚠️ `paymentId` TEKİL: aynı tahsilat için iki fatura kesilemez. Kısıt
     burada kaydedilmezse "ödeme başına tek fatura" testi sahte geçer. */
  invoice: {
    unique: ['id', 'paymentId'],
    defaults: {
      belgeTuru: 'BELIRSIZ', durum: 'BEKLIYOR', providerRef: null,
      invoiceNumber: null, issuedAt: null, hataMesaji: null, not: null,
    },
  },
  billingSubscription: { unique: ['id', 'workspaceId', 'subscriptionReferenceCode'] },
  edgeApiKey: { unique: ['id', 'keyHash'], defaults: { label: null, revokedAt: null, lastUsedAt: null } },
  wpDeploymentReceipt: {
    unique: ['id', 'boostRunId', 'idempotencyKey'],
    defaults: { protocolVersion: 2, appliedAt: null },
  },
  wpConnectorNonce: { unique: ['id', 'nonceHash'] },
  authToken: { unique: ['id', 'tokenHash'], defaults: { usedAt: null } },
  refreshToken: { unique: ['id', 'tokenHash'], defaults: { rotatedAt: null, revokedAt: null } },
  auditLog: { unique: ['id'], defaults: { userId: null, workspaceId: null, targetType: null, targetId: null, ip: null, meta: null } },
  sharedReport: { unique: ['id', 'token'], defaults: { expiresAt: null } },
  citationMetric: { unique: ['id'] },
  benchmarkingResult: { unique: ['id'] },
  comparisonMetric: { unique: ['id'] },
  competitor: { unique: ['id'], composite: [['tenantId', 'url']] },
  assetCache: { unique: ['id'], composite: [['tenantId', 'assetType']] },
  boostRun: { unique: ['id'], defaults: { status: 'GENERATED', source: 'ASSET_GENERATION', targetQueries: [], focusTopics: [], reason: null, context: null, baselineScore: null, rolledBackFromId: null } },
  contentDraft: { unique: ['id'], defaults: { status: 'DRAFT', targetPage: null, serviceScope: null, evidence: null, approvedAt: null, approvedById: null, publishedAt: null, wpPostId: null, wpUrl: null } },
  aiReferralHit: { unique: ['id'], defaults: { referrerHost: null } },
  aiCrawlHit: { unique: ['id'] },
  aiConversion: { unique: ['id'], defaults: { value: null, currency: null } },
  serpRankCheck: { unique: ['id'], defaults: { avgPosition: null, rankedCount: 0, totalQueries: 0 } },
  technicalCrawl: { unique: ['id'], defaults: { competitorId: null, brokenCount: 0, redirectCount: 0, duplicateCount: 0 } },
  actionProgress: { unique: ['id'], composite: [['tenantId', 'actionKey']] },
  weeklyReport: { unique: ['id'] },
  anomalyLog: { unique: ['id'] },
  jobQueueTracker: { unique: ['id'], defaults: { status: 'PENDING', context: null, errorLog: null, tenantId: null, workspaceId: null, skipCode: null, skipReason: null } },
  gscConnection: { unique: ['id', 'tenantId'], defaults: { status: 'CONNECTED', scope: null, propertyUrl: '', lastSyncedAt: null, lastResult: null, lastError: null } },
  wpConnection: { unique: ['id', 'tenantId'], defaults: { status: 'CONNECTED', lastPublishedAt: null, lastError: null } },

  /* ───── Okami Studio (platformdan bağımsız içerik/dağıtım katmanı) ─────
     ⚠️ VARSAYILANLAR EKSİKSİZ YAZILDI, kısaltılmadı. Bu tablolardaki sorgular
        `{ not: null }` ve `{ in: [...] }` ile SÜZÜYOR; bu sahte istemcide `not`
        ham karşılaştırma yapıyor (`undefined !== null` = TRUE). Varsayılanı
        yazılmayan her nullable alan, hiç dokunulmamış satırları da eşleştirip
        testi YEŞİL gösterirken üretimde farklı davranırdı — usageReservation
        satırındaki notta anlatılan tuzağın aynısı. */
  brandProfile: { unique: ['id', 'tenantId'], defaults: { legalName: null, phone: null, email: null, address: null, serviceAreas: [], offerings: null, warrantyTerms: null, deliveryTerms: null, foundingYear: null, certifications: null, bannedPhrases: [], disallowedClaims: [], toneOfVoice: null, lockedFields: [] } },
  contentDocument: { unique: ['id'], composite: [['tenantId', 'canonicalUrlKey']], defaults: { title: null, sourceType: 'URL', externalDocumentId: null, externalSiteId: null, connectorType: null, connectorMetadata: null, currentRevisionId: null, contentFingerprint: null, analysisVersion: 0, lastSeenAt: null, isActive: true } },
  contentRevision: { unique: ['id'], composite: [['documentId', 'revisionNumber']], defaults: { state: 'DRAFT', origin: 'HUMAN', bodyHtml: null, rationale: null, claims: null, validationState: 'PENDING', validationReport: null, munazaraRaporu: null, validatedAt: null, validationAttempts: 0, autoFixRounds: 0, createdById: null, approvedAt: null, approvedById: null, supersededAt: null, supersededById: null } },
  seoConfiguration: { unique: ['id', 'documentId'], defaults: { title: null, metaDescription: null, canonicalUrl: null, robotsIndex: true, robotsFollow: true, ogTitle: null, ogDescription: null, ogImageUrl: null, twitterCard: null, schemaJson: null, llmsTxt: null, sourceRevisionId: null, contentHash: null, liveAt: null, lastKnownGood: null } },
  analysisRun: { unique: ['id'], defaults: { documentId: null, state: 'PENDING', analysisVersion: 1, engineVersion: null, degraded: false, degradedReason: null, findings: null, metrics: null, score: null, completedAt: null } },
  deploymentTarget: { unique: ['id'], composite: [['tenantId', 'connectorType', 'label']], defaults: { config: null, isDefault: false, isActive: true } },
  contentDeployment: { unique: ['id', 'idempotencyKey'], defaults: { state: 'PENDING', receipt: null, deliveredAt: null, liveAt: null, verifiedAt: null, failedAt: null, failureReason: null, rollbackOfId: null, impactState: 'UNMEASURED', impactBaseline: null, impact: null } },
  deploymentVerification: { unique: ['id'], defaults: { observed: null, expectedHash: null, observedHash: null, note: null } },
  connectorInstallation: { unique: ['id', 'secretHash'], defaults: { externalSiteId: null, secretEnc: '', secretHint: null, version: null, status: 'ACTIVE', capabilities: null, lastHealth: null, lastSeenAt: null, revokedAt: null } },
  connectorNonce: { unique: ['id'], composite: [['installationId', 'nonce']], defaults: {} },
};

export function createFakePrisma() {
  const fake = { __fake: true };
  for (const [name, opts] of Object.entries(TABLES)) {
    fake[name] = new Table(name, opts);
  }

  /** Tüm tabloların anlık görüntüsü (nesne kimliği korunur; bkz. dosya başı). */
  const anlikGoruntu = () => {
    const g = {};
    for (const name of Object.keys(TABLES)) {
      g[name] = fake[name].rows.map((satir) => ({ satir, alanlar: { ...satir } }));
    }
    return g;
  };

  /** Anlık görüntüye dön: eklenenler düşer, silinenler geri gelir, değişenler eski hâline. */
  const geriYukle = (g) => {
    for (const name of Object.keys(TABLES)) {
      fake[name].rows = g[name].map(({ satir, alanlar }) => {
        for (const anahtar of Object.keys(satir)) {
          if (!(anahtar in alanlar)) delete satir[anahtar];
        }
        Object.assign(satir, alanlar);
        return satir;
      });
    }
  };

  /* Callback-form transaction: `fake`in kendisi tx istemcisi olarak geçiyor.
     ⚠️ HATA HÂLİNDE GERİ ALINIYOR (08-21). Gerekçesi dosya başında: geri alma
        olmadan arıza enjeksiyonu testleri düzenek kaynaklı sahte hata üretiyor.
     ⚠️ İç içe işlemde de doğru: her çağrı kendi anlık görüntüsüne dönüyor. */
  fake.$transaction = async (arg) => {
    if (typeof arg === 'function') {
      const g = anlikGoruntu();
      try {
        return await arg(fake);
      } catch (err) {
        geriYukle(g);
        throw err;
      }
    }
    if (Array.isArray(arg)) return Promise.all(arg);
    throw new Error('fakePrisma: unsupported $transaction argument');
  };

  /** Test yardımcıları: arıza enjeksiyonu düzeneği bunları kullanıyor. */
  fake.__anlikGoruntu = anlikGoruntu;
  fake.__geriYukle = geriYukle;

  fake.$disconnect = async () => {};
  fake.$connect = async () => {};

  /** Wipe every table — call in beforeEach for isolation. */
  fake.__reset = () => {
    for (const name of Object.keys(TABLES)) fake[name].rows = [];
  };

  /** Seed rows directly into a table, bypassing create() hooks. */
  fake.__seed = (table, rows) => {
    for (const data of rows) {
      const row = { ...data };
      for (const [field, value] of Object.entries(fake[table].defaults || {})) {
        if (row[field] === undefined) row[field] = value;
      }
      /* ⚠️ Tohumlama da TABLO BAZLI damgalıyor: `create` ile ayrışırsa
         "tohumlanan satırda kolon var, yaratılanda yok" gibi bir sapma doğar. */
      zamanDamgalariniYaz(table, row, new Date());
      Object.defineProperty(row, '__seq', { value: nextSeq(), enumerable: false });
      fake[table].rows.push(row);
    }
  };

  return fake;
}

export default createFakePrisma;
