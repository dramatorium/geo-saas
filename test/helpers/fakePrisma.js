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
 */

import crypto from 'crypto';

let seq = 0;
function nextSeq() {
  seq += 1;
  return seq;
}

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
    if (typeof value === 'string' && /(At|Until)$/.test(key) && /^\d{4}-\d{2}-\d{2}T/.test(value)) {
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

/** Evaluate one field condition (scalar equality or nested operator object). */
function matchField(rowValue, condition) {
  if (condition === null) return rowValue === null || rowValue === undefined;
  if (typeof condition === 'object' && !(condition instanceof Date)) {
    return Object.entries(condition).every(([op, operand]) => {
      switch (op) {
        case 'equals': return esitMi(rowValue, operand);
        case 'not': return !esitMi(rowValue, operand);
        case 'gt': return rowValue > operand;
        case 'gte': return rowValue >= operand;
        case 'lt': return rowValue < operand;
        case 'lte': return rowValue <= operand;
        case 'in': return Array.isArray(operand) && operand.includes(rowValue);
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

function matchWhere(row, where = {}) {
  return Object.entries(where).every(([field, condition]) => {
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

  _order(rows, orderBy) {
    if (!orderBy) return rows;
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
    const now = new Date();
    if (row.createdAt === undefined) row.createdAt = now;
    if (row.updatedAt === undefined) row.updatedAt = now;
    Object.defineProperty(row, '__seq', { value: nextSeq(), enumerable: false });
    this._checkUnique(row);
    this.rows.push(row);
    return clone(row);
  }

  async findUnique({ where, select } = {}) {
    const row = this.rows.find((r) => matchWhere(r, where));
    return row ? selectUygula(clone(row), select) : null;
  }

  async findFirst({ where = {}, orderBy, select } = {}) {
    const matched = this._order(this.rows.filter((r) => matchWhere(r, where)), orderBy);
    return matched.length ? selectUygula(clone(matched[0]), select) : null;
  }

  async findMany({ where = {}, orderBy, take, skip, select } = {}) {
    let matched = this._order(this.rows.filter((r) => matchWhere(r, where)), orderBy);
    if (typeof skip === 'number') matched = matched.slice(skip);
    if (typeof take === 'number') matched = matched.slice(0, take);
    return matched.map((r) => selectUygula(clone(r), select));
  }

  async update({ where, data }) {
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
    row.updatedAt = new Date();
    return clone(row);
  }

  async updateMany({ where = {}, data }) {
    const matched = this.rows.filter((r) => matchWhere(r, where));
    matched.forEach((row) => { applyData(row, data); row.updatedAt = new Date(); });
    return { count: matched.length };
  }

  async upsert({ where, create, update }) {
    const row = this.rows.find((candidate) => matchWhere(candidate, where));
    if (row) return this.update({ where: { id: row.id }, data: update });
    return this.create({ data: create });
  }

  async delete({ where }) {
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
    const before = this.rows.length;
    this.rows = this.rows.filter((row) => !matchWhere(row, where));
    return { count: before - this.rows.length };
  }

  async count({ where = {} } = {}) {
    return this.rows.filter((r) => matchWhere(r, where)).length;
  }

  async groupBy({ by = [], where = {}, _count } = {}) {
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
  workspace: { unique: ['id'], defaults: { plan: 'FREE', planPaidUntil: null, planSource: 'MANUAL' } },
  workspaceInvite: { unique: ['id', 'tokenHash'], defaults: { email: null, acceptedAt: null, invitedById: null, role: 'CLIENT' } },
  /* ⚠️ `googleSub` HEM unique HEM default (08-19, Google ile giriş):
     `googleHesabiCoz` ilk olarak `findUnique({ where: { googleSub } })`
     çağırıyor. Unique listesinde olmasa bu sorgu hiç çalışmaz; varsayılan
     olmasa da parolayla açılmış eski satırlar `undefined` taşır ve
     `googleSub: null` araması onları YANLIŞLIKLA eşleştirebilirdi.
     `password` varsayılanı da aynı sebeple: kolon artık nullable. */
  user: {
    unique: ['id', 'email', 'googleSub', 'username'],
    defaults: { emailVerifiedAt: null, sessionVersion: 0, password: null, googleSub: null },
  },
  tenant: { unique: ['id', 'slug'], composite: [['workspaceId', 'url']], defaults: { isActive: true, siteContentHash: null, siteContentState: null, siteContentScannedAt: null, siteContentChangedAt: null, siteContentBlockReason: null, siteContentBlockDetail: null, siteContentBlockAt: null, siteContentBlockHash: null } },
  /* ⚠️ `consumeFailedAt`/`consumeFailReason` VARSAYILANI ŞART: bekleyen borç
     taraması `where: { consumeFailedAt: { not: null } }` ile süzüyor ve bu sahte
     istemcide `not` operatörü ham karşılaştırma yapıyor (`undefined !== null` =
     TRUE). Varsayılan olmasa damgasız her rezervasyon "borçlu" görünür ve
     süpürme onları yanlışlıkla CONSUMED yazardı. */
  usageReservation: { unique: ['id', 'jobTrackerId'], defaults: { status: 'RESERVED', consumedAt: null, releasedAt: null, releaseReason: null, jobTrackerId: null, queueJobId: null, tenantId: null, consumeFailedAt: null, consumeFailReason: null } },
  usageEvent: { unique: ['id', 'reservationId'] },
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
  wordPressInstallation: { unique: ['id', 'instanceId'] },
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
  wordpressInstallation: {
    unique: ['id', 'instanceId'],
    defaults: {
      pluginVersion: null,
      wordpressVersion: null,
      phpVersion: null,
      lastReceiptAt: null,
    },
  },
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
  contentRevision: { unique: ['id'], composite: [['documentId', 'revisionNumber']], defaults: { state: 'DRAFT', origin: 'HUMAN', bodyHtml: null, rationale: null, claims: null, validationState: 'PENDING', validationReport: null, validatedAt: null, validationAttempts: 0, autoFixRounds: 0, createdById: null, approvedAt: null, approvedById: null, supersededAt: null, supersededById: null } },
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
      if (row.createdAt === undefined) row.createdAt = new Date();
      Object.defineProperty(row, '__seq', { value: nextSeq(), enumerable: false });
      fake[table].rows.push(row);
    }
  };

  return fake;
}

export default createFakePrisma;
