/**
 * NÖBETÇİ: Prisma şemasının İKİ bütünlük kuralı (08-19).
 *
 * KURAL 1 - Studio'nun dört modelinde `tenantId` GERÇEK yabancı anahtar olmalı:
 *   ContentRevision, SeoConfiguration, ContentDeployment, DeploymentVerification.
 *   Bunlar 08-16'da düz `String tenantId` ile doğdu (kardeş beş model gerçek
 *   relation taşırken). FK yokken var olmayan ya da yanlış bir tenantId'yi
 *   veritabanı kabul ediyordu; satır hiçbir ekranda görünmüyor çünkü tüm Studio
 *   okumaları `where: { tenantId }` süzgeciyle çalışıyor. Yani belirti sessiz
 *   veri kaybı.
 *
 * KURAL 2 - `WpDeploymentReceipt.boostRunId` Cascade OLMAMALI. Model kendi
 *   açıklamasında "değişmez makbuz" diyor; Cascade ile BoostRun silinince
 *   makbuz da gidiyordu, yani sözü ile davranışı çelişiyordu.
 *
 * ⚠️⚠️ NEDEN STATİK NÖBETÇİ: `npm test` ağsız ve sahte Prisma ile koşuyor
 *    (`test/helpers/fakePrisma.js` yabancı anahtar UYGULAMIYOR). Yani hiçbir
 *    davranışsal test bu sınıfı yakalayamaz; testler yeşilken veritabanı bozuk
 *    veri kabul eder. Gerçek Postgres'e çıkmadan yakalamanın tek yolu şema
 *    metnini taramak.
 *
 * ⚠️⚠️ METİN TARAMASI YALANCI YEŞİL VERİR, o yüzden iki savunma var:
 *    (a) tarama YORUMLARI SÖKÜYOR. Zorunlu, çünkü bu düzeltmenin kendi
 *        yorumları içinde birebir `onDelete: Cascade` ve `ADD CONSTRAINT`
 *        metinleri geçiyor; yorumu okuyan bir tarayıcı hem yanlış geçer hem
 *        yanlış kalır.
 *    (b) sökücünün kendisi ayrı bir testle sınanıyor (aşağıdaki "yorum sökücü"
 *        testi): yorum satırına gizlenmiş sahte bir relation'ı görmemeli.
 *    Nöbetçi bilerek kırılıp doğrulandı: Restrict'i Cascade yapmak, bir relation
 *    satırını silmek ve o satırı YORUMA ALMAK, üçü de testi düşürüyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SEMA_YOLU = path.join(ROOT, 'prisma', 'schema.prisma');
const MIGRATION_YOLU = path.join(
  ROOT, 'prisma', 'migrations', '20260819120000_studio_tenant_fk_ve_makbuz_koruma', 'migration.sql',
);

/** FK'sı bu turda eklenen dört model. */
const DORT_MODEL = ['ContentRevision', 'SeoConfiguration', 'ContentDeployment', 'DeploymentVerification'];

/**
 * Satır içi `//` yorumunu keser. `https://` gibi şema ayracını KESMEZ: yorum
 * başlangıcı sayılması için `//` iki nokta ile öncelenmemiş olmalı.
 * `///` ile başlayan Prisma doküman yorumları da bu kuralla tamamen düşer.
 */
function yorumsuz(satir) {
  return satir.replace(/(^|[^:])\/\/.*$/, '$1');
}

/** Bir model gövdesini yorumsuz satırlara böler (boş satırlar atılır). */
function kodSatirlari(govde) {
  return govde.split('\n').map(yorumsuz).filter((l) => l.trim() !== '');
}

/** `model X { ... }` gövdesini ham (yorumlu) döner; yoksa null. */
function modelGovdesi(sema, ad) {
  const basla = new RegExp(`^model\\s+${ad}\\s*\\{[^\\n]*$`, 'm').exec(sema);
  if (!basla) return null;
  const bas = basla.index + basla[0].length;
  const son = sema.indexOf('\n}', bas);
  assert.ok(son > bas, `${ad}: model bloğunun sonu bulunamadı`);
  return sema.slice(bas, son);
}

/** Modelin yorumsuz satırları içinde `<ad> <Tip>` ile başlayan alanı bulur. */
function alanSatiri(sema, model, alanAdi, tipDeseni) {
  const govde = modelGovdesi(sema, model);
  assert.ok(govde, `${model} modeli şemada yok`);
  return kodSatirlari(govde).find((l) => new RegExp(`^\\s*${alanAdi}\\s+${tipDeseni}\\s`).test(l)) || null;
}

/** SQL'den `--` yorumlarını söker. Bu migration'ın yorumları içinde birebir
 *  `ADD CONSTRAINT`, `DELETE FROM "BoostRun"` gibi metinler geçiyor; sökmeden
 *  yapılan sıra/varlık denetimi anlamsız olurdu. (Metin sabiti içinde `--`
 *  yok, bu dosyada o durum aranmıyor.) */
function sqlKodu(sql) {
  return sql.split('\n').map((l) => l.replace(/--.*$/, '')).join('\n');
}

const sema = readFileSync(SEMA_YOLU, 'utf8');

// ─────────────────────────────────────────────────────────────────────────────
// Önce tarayıcının kendisi: yoruma gizlenmiş bir relation "var" sayılmamalı.
// ─────────────────────────────────────────────────────────────────────────────
test('yorum sökücü: yoruma alınmış relation alan sayılmaz (yalancı yeşil kalkanı)', () => {
  const sahte = [
    'model Sahte {',
    '  id       String @id',
    '  tenantId String',
    '  // tenant   Tenant @relation(fields: [tenantId], references: [id], onDelete: Cascade)',
    '  /// tenant   Tenant @relation(fields: [tenantId], references: [id], onDelete: Cascade)',
    '  url      String // https://ornek.test/yol',
    '}',
  ].join('\n');
  const govde = modelGovdesi(sahte, 'Sahte');
  const satirlar = kodSatirlari(govde);
  assert.equal(satirlar.some((l) => /^\s*tenant\s+Tenant\s/.test(l)), false,
    'yoruma alınmış relation KOD sayıldı, tarama yalancı yeşil veriyor');
  // `https://` kesilmemeli, yoksa alan tipleri bozulur ve tarama sessizce kayar.
  assert.ok(satirlar.some((l) => /url\s+String/.test(l)), 'url alanı yorum sökücüde kayboldu');
});

// ─────────────────────────────────────────────────────────────────────────────
// KURAL 1
// ─────────────────────────────────────────────────────────────────────────────
for (const model of DORT_MODEL) {
  test(`${model}.tenantId gerçek FK taşıyor (Cascade)`, () => {
    const satir = alanSatiri(sema, model, 'tenant', 'Tenant');
    assert.ok(satir, `${model}: \`tenant Tenant @relation(...)\` alanı YOK, tenantId FK'sız`);
    assert.match(satir, /@relation\(\s*fields:\s*\[tenantId\]\s*,\s*references:\s*\[id\]\s*,\s*onDelete:\s*Cascade\s*\)/,
      `${model}: tenant relation'ı beklenen biçimde değil (fields/references/onDelete)`);
  });
}

test('Tenant modeli dört karşı-taraf dizisini taşıyor', () => {
  const govde = modelGovdesi(sema, 'Tenant');
  assert.ok(govde, 'Tenant modeli yok');
  const satirlar = kodSatirlari(govde);
  for (const model of DORT_MODEL) {
    const bulundu = satirlar.some((l) => new RegExp(`^\\s*\\w+\\s+${model}\\[\\]\\s*$`).test(l));
    assert.ok(bulundu, `Tenant: ${model}[] karşı-tarafı yok (Prisma relation'ı doğrulamaz)`);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// KURAL 2
// ─────────────────────────────────────────────────────────────────────────────
test('WpDeploymentReceipt.boostRunId Cascade DEĞİL (değişmez makbuz korunuyor)', () => {
  const satir = alanSatiri(sema, 'WpDeploymentReceipt', 'boostRun', 'BoostRun');
  assert.ok(satir, 'WpDeploymentReceipt: boostRun relation alanı bulunamadı');
  assert.ok(!/onDelete:\s*Cascade/.test(satir),
    'BoostRun silinince "değişmez" makbuz da siliniyor; boostRunId Cascade OLAMAZ');
  // Bugünkü karar Restrict. Değiştirilecekse tenant silme yolu (deleteTenant /
  // deleteOwnAccount / junkCleanup) GERÇEK Postgres'te yeniden ölçülmeli:
  // Tenant -> BoostRun ve Tenant -> WpDeploymentReceipt cascade'leri bir elmas
  // oluşturuyor ve bu satır o elmasın kapanış kenarı.
  assert.match(satir, /onDelete:\s*Restrict/,
    'boostRunId aksiyonu değişmiş; testi güncellemeden önce tenant silme yolunu yeniden ölç');
});

// ─────────────────────────────────────────────────────────────────────────────
// Migration dosyası
// ─────────────────────────────────────────────────────────────────────────────
test('migration dosyası var ve kısıtları ekliyor', () => {
  assert.ok(existsSync(MIGRATION_YOLU), `migration yok: ${MIGRATION_YOLU}`);
  const sql = sqlKodu(readFileSync(MIGRATION_YOLU, 'utf8'));
  assert.match(sql, /ADD CONSTRAINT/, 'migration hiç ADD CONSTRAINT içermiyor');
  for (const model of DORT_MODEL) {
    assert.ok(sql.includes(`ADD CONSTRAINT "${model}_tenantId_fkey"`), `${model}_tenantId_fkey eklenmiyor`);
  }
  assert.ok(sql.includes('DROP CONSTRAINT "WpDeploymentReceipt_boostRunId_fkey"'),
    'makbuz FK\'si önce DROP edilmeden aksiyonu değiştirilemez');
  assert.match(sql, /ADD CONSTRAINT "WpDeploymentReceipt_boostRunId_fkey"[^;]*ON DELETE RESTRICT/,
    'makbuz FK\'si RESTRICT ile yeniden kurulmuyor');
});

test('migration: yetim temizliği FK eklemeden ÖNCE koşuyor', () => {
  const sql = sqlKodu(readFileSync(MIGRATION_YOLU, 'utf8'));
  const ilkEkleme = sql.indexOf('ADD CONSTRAINT "');
  assert.ok(ilkEkleme > 0, 'ADD CONSTRAINT bulunamadı');
  for (const model of DORT_MODEL) {
    // Tek bir yetim satır `ADD CONSTRAINT`i 23503 ile düşürür ve deploy durur
    // (yerel PG 16.14 replikasında ölçüldü). Bu yüzden hem onarım hem yedek
    // silme, kısıt eklemeden ÖNCE gelmek zorunda.
    const onarim = sql.indexOf(`UPDATE "${model}"`);
    const silme = sql.indexOf(`DELETE FROM "${model}"`);
    assert.ok(onarim > 0 && onarim < ilkEkleme, `${model}: yetim ONARIMI yok ya da FK'dan sonra`);
    assert.ok(silme > 0 && silme < ilkEkleme, `${model}: yedek yetim SİLME yok ya da FK'dan sonra`);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// Sınıfı kapatan genel nöbetçi: yeni bir model FK'sız `tenantId` ile gelmesin.
// ─────────────────────────────────────────────────────────────────────────────
/**
 * Gerekçeli muafiyetler. Buraya satır eklemek "bu modelde tenant FK'si
 * BİLEREK yok" demektir; gerekçeyi yaz.
 */
const MUAF = new Map([
  ['UsageReservation', 'tenantId `String?` ve yalnız etiket; sahibi Workspace (FK orada). Tenant FK\'si eklenecekse Cascade DEĞİL SetNull olmalı, yoksa site silmek muhasebe kaydını yok eder.'],
  ['UsageEvent', 'Aynı gerekçe: nullable etiket, sahibi Workspace, faturalama kaydı tenant silinince kaybolmamalı.'],
  ['PromptIntentClassification', 'AYNI SINIF, HENÜZ KAPATILMADI (prompt omurgası, 08-17). Sahibi TrackedPrompt üzerinden bağlı; ayrı bir turda ölçülüp eklenmeli.'],
  ['PromptMeasurement', 'AYNI SINIF, HENÜZ KAPATILMADI (prompt omurgası, 08-17). Sahibi CitationMetric/TrackedPrompt üzerinden bağlı.'],
  ['AjanOnayi', 'YETKİ KAYDI, tenant FK\'si BİLEREK yok (Faz 1, 09-04). Onay kimin neyi yetkilendirdiğinin kalıcı kaydı; Cascade silme, kiracı silindiğinde "kim izin vermişti" sorusunun cevabını da silerdi. Aynı gerekçe LlmCall/AgentRun satırlarında yazılı.'],
  ['AgentRun', 'KOŞUM KAYDI, tenant FK\'si BİLEREK yok (Faz 1, 09-03). Aynı gerekçe LlmCall\'de yazılı: bağlam her zaman dolu değil (operatör tetiklemesi) ve Cascade silme, kiracı silindiğinde harcama geçmişini de silerdi.'],
  ['KrediHareketi', 'DEFTER KAYDI, tenant FK\'si BİLEREK yok (kredi sistemi, 2026-10-02). Bakiye bu satırların toplamı; Cascade silme, site silindiğinde defteri bozar ve bakiye defterle TUTMAZ (`krediMutabakati` tam bunu ölçüyor). `tenantId` burada yalnız etiket: "bu kredi hangi site için yandı" dökümü. Sahibi Workspace, FK orada.'],
  ['LlmCall', 'MUHASEBE KAYDI, tenant FK\'si BİLEREK yok (Faz 1, 09-03). İki sebep: (a) bağlam AsyncLocalStorage\'dan geliyor ve her zaman dolu değil (operatör betiği, açılış işi), FK zorunlu olsa bağlamsız çağrı yazılamaz ve ölçüm kaybolurdu; (b) Cascade silme, kiracı silindiğinde GEÇMİŞ HARCAMAYI da silerdi. Aynı gerekçe UsageEvent/UsageReservation satırlarında da yazılı.'],
]);

test('tenantId taşıyan her model tenant relation da taşır (muaflar hariç)', () => {
  const bloklar = [...sema.matchAll(/^model\s+(\w+)\s*\{/gm)].map((m) => m[1]);
  const eksik = [];
  for (const model of bloklar) {
    const satirlar = kodSatirlari(modelGovdesi(sema, model));
    const skalerVar = satirlar.some((l) => /^\s*tenantId\s+String\??\s*$/.test(l.trimEnd()));
    if (!skalerVar) continue;
    const relVar = satirlar.some((l) => /^\s*tenant\s+Tenant\??\s+@relation/.test(l));
    if (!relVar && !MUAF.has(model)) eksik.push(model);
    if (relVar && MUAF.has(model)) {
      assert.fail(`${model} artık tenant relation taşıyor; MUAF listesinden çıkar (liste çürümesin)`);
    }
  }
  assert.deepEqual(eksik, [], `FK'sız tenantId taşıyan model(ler): ${eksik.join(', ')}`);
});
