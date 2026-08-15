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
 *   - callback-form `$transaction` (no rollback — see LIMITATION below).
 *
 * LIMITATION: `$transaction(fn)` simply invokes `fn(self)`; there is no
 * rollback on throw. The code paths under test only mutate AFTER all guard
 * checks pass, so a throw never leaves a partial write. Tests assert this
 * holds; if a future change mutates-then-throws, add a real DB integration test.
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
    // Revive ISO date strings on known date-ish keys back into Date objects so
    // callers comparing `expiresAt <= new Date()` keep working.
    if (typeof value === 'string' && /At$/.test(key) && /^\d{4}-\d{2}-\d{2}T/.test(value)) {
      return new Date(value);
    }
    return value;
  });
}

/** Evaluate one field condition (scalar equality or nested operator object). */
function matchField(rowValue, condition) {
  if (condition === null) return rowValue === null || rowValue === undefined;
  if (typeof condition === 'object' && !(condition instanceof Date)) {
    return Object.entries(condition).every(([op, operand]) => {
      switch (op) {
        case 'equals': return rowValue === operand;
        case 'not': return rowValue !== operand;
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
  constructor(name, { unique = [], defaults = {} } = {}) {
    this.name = name;
    this.unique = unique; // list of field names that must be globally unique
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

  async findUnique({ where }) {
    const row = this.rows.find((r) => matchWhere(r, where));
    return row ? clone(row) : null;
  }

  async findFirst({ where = {}, orderBy } = {}) {
    const matched = this._order(this.rows.filter((r) => matchWhere(r, where)), orderBy);
    return matched.length ? clone(matched[0]) : null;
  }

  async findMany({ where = {}, orderBy, take, skip } = {}) {
    let matched = this._order(this.rows.filter((r) => matchWhere(r, where)), orderBy);
    if (typeof skip === 'number') matched = matched.slice(skip);
    if (typeof take === 'number') matched = matched.slice(0, take);
    return matched.map(clone);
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
  workspace: { unique: ['id'] },
  workspaceInvite: { unique: ['id', 'tokenHash'], defaults: { email: null, acceptedAt: null, invitedById: null, role: 'CLIENT' } },
  user: { unique: ['id', 'email'], defaults: { emailVerifiedAt: null, sessionVersion: 0 } },
  tenant: { unique: ['id'], defaults: { isActive: true, siteContentHash: null, siteContentState: null, siteContentScannedAt: null, siteContentChangedAt: null, siteContentBlockReason: null, siteContentBlockDetail: null, siteContentBlockAt: null, siteContentBlockHash: null } },
  /* ⚠️ `consumeFailedAt`/`consumeFailReason` VARSAYILANI ŞART: bekleyen borç
     taraması `where: { consumeFailedAt: { not: null } }` ile süzüyor ve bu sahte
     istemcide `not` operatörü ham karşılaştırma yapıyor (`undefined !== null` =
     TRUE). Varsayılan olmasa damgasız her rezervasyon "borçlu" görünür ve
     süpürme onları yanlışlıkla CONSUMED yazardı. */
  usageReservation: { unique: ['id'], defaults: { status: 'RESERVED', consumedAt: null, releasedAt: null, releaseReason: null, jobTrackerId: null, queueJobId: null, tenantId: null, consumeFailedAt: null, consumeFailReason: null } },
  usageEvent: { unique: ['id', 'reservationId'] },
  payment: { unique: ['id', 'providerRef'], defaults: { status: 'PENDING', currency: 'TRY', planGranted: null, paidAt: null } },
  billingSubscription: { unique: ['id', 'workspaceId', 'subscriptionReferenceCode'] },
  edgeApiKey: { unique: ['id', 'keyHash'], defaults: { label: null, revokedAt: null, lastUsedAt: null } },
  authToken: { unique: ['id', 'tokenHash'], defaults: { usedAt: null } },
  refreshToken: { unique: ['id', 'tokenHash'], defaults: { rotatedAt: null, revokedAt: null } },
  auditLog: { unique: ['id'], defaults: { userId: null, workspaceId: null, targetType: null, targetId: null, ip: null, meta: null } },
  sharedReport: { unique: ['id', 'token'], defaults: { expiresAt: null } },
  citationMetric: { unique: ['id'] },
  benchmarkingResult: { unique: ['id'] },
  comparisonMetric: { unique: ['id'] },
  competitor: { unique: ['id'] },
  assetCache: { unique: ['id'] },
  boostRun: { unique: ['id'], defaults: { status: 'GENERATED', source: 'ASSET_GENERATION', targetQueries: [], focusTopics: [], reason: null, context: null, baselineScore: null, rolledBackFromId: null } },
  contentDraft: { unique: ['id'], defaults: { status: 'DRAFT', targetPage: null, serviceScope: null, evidence: null, approvedAt: null, approvedById: null, publishedAt: null, wpPostId: null, wpUrl: null } },
  aiReferralHit: { unique: ['id'], defaults: { referrerHost: null } },
  aiCrawlHit: { unique: ['id'] },
  aiConversion: { unique: ['id'], defaults: { value: null, currency: null } },
  serpRankCheck: { unique: ['id'], defaults: { avgPosition: null, rankedCount: 0, totalQueries: 0 } },
  technicalCrawl: { unique: ['id'], defaults: { competitorId: null, brokenCount: 0, redirectCount: 0, duplicateCount: 0 } },
  actionProgress: { unique: ['id'] },
  weeklyReport: { unique: ['id'] },
  anomalyLog: { unique: ['id'] },
  jobQueueTracker: { unique: ['id'], defaults: { status: 'PENDING', context: null, errorLog: null, tenantId: null, workspaceId: null, skipCode: null, skipReason: null } },
  gscConnection: { unique: ['id', 'tenantId'], defaults: { status: 'CONNECTED', scope: null, propertyUrl: '', lastSyncedAt: null, lastResult: null, lastError: null } },
  wpConnection: { unique: ['id', 'tenantId'], defaults: { status: 'CONNECTED', lastPublishedAt: null, lastError: null } },
};

export function createFakePrisma() {
  const fake = { __fake: true };
  for (const [name, opts] of Object.entries(TABLES)) {
    fake[name] = new Table(name, opts);
  }

  // Callback-form transaction: pass the fake itself as the tx client. Array
  // form supported for completeness. No rollback (see file header).
  fake.$transaction = async (arg) => {
    if (typeof arg === 'function') return arg(fake);
    if (Array.isArray(arg)) return Promise.all(arg);
    throw new Error('fakePrisma: unsupported $transaction argument');
  };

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
