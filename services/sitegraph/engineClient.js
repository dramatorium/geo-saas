/**
 * C++ Site Graph motorunun Node ORKESTRASYON katmanı.
 *
 * ⚠️⚠️ BU DOSYA HESAP YAPMAZ. PageRank, tıklama derinliği, SimHash/MinHash,
 *    kümeleme ve snapshot farkı ALGORİTMALARI YALNIZ C++ tarafında. Buraya bir
 *    "JS yedeği" yazmak iki uygulamayı senkron tutma borcu doğurur ve er ya da
 *    geç ikisi ayrışır; o noktada hangisinin doğru olduğunu kimse bilemez.
 *    Motor yoksa doğru davranış hesaplamak DEĞİL, DEGRADED işaretlemektir.
 *
 * ⚠️⚠️ SHELL YOK. `spawn(cmd, args, {shell:false})` kullanılıyor. Kabuk üzerinden
 *    çalıştırmak, snapshot içeriğindeki bir karakterin komut olarak
 *    yorumlanmasına kapı açardı. Motor zaten ARGÜMAN ALMIYOR; veri yalnız
 *    stdin'den giriyor.
 *
 * ⚠️ ÇOCUK SÜREÇ ÇÖKERSE KUYRUK ÇÖKMEZ. Her hata yolu `{ ok:false, degraded }`
 *    döner; bu modül throw etmez (yalnız programlama hatası sayılan girdi
 *    doğrulamasında AppError atar).
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { AppError } from '../../middleware/errorHandler.js';
import logger from '../logger.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Sözleşme sürümü — C++ tarafındaki `kSchemaVersion` ile AYNI olmak zorunda. */
export const SCHEMA_VERSION = 1;

/** Varsayılan zaman aşımı. */
export const DEFAULT_TIMEOUT_MS = 30_000;

/** Girdi/çıktı sert sınırları (C++ tarafıyla aynı). */
export const MAX_INPUT_BYTES = 64 * 1024 * 1024;
export const MAX_OUTPUT_BYTES = 32 * 1024 * 1024;
export const MAX_STDERR_BYTES = 64 * 1024;

/** C++ çıkış kodu sözleşmesi. */
export const EXIT_CODES = Object.freeze({
  0: 'ok',
  1: 'malformed_input',
  2: 'input_too_large',
  3: 'output_too_large',
  4: 'internal_error',
});

/** Motorun aranacağı yollar (ilk bulunan kullanılır). */
export function engineCandidates() {
  const fromEnv = process.env.OKAMI_SITE_GRAPH_BIN;
  return [
    ...(fromEnv ? [fromEnv] : []),
    path.join(ROOT, 'site-graph-core', 'build', 'okami-site-graph'),
    path.join(ROOT, 'site-graph-core', 'build-asan', 'okami-site-graph'),
    '/usr/local/bin/okami-site-graph',
  ];
}

/** Çalıştırılabilir motoru bulur; yoksa null. */
export function resolveEnginePath() {
  for (const candidate of engineCandidates()) {
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      return candidate;
    } catch { /* sıradaki adaya bak */ }
  }
  return null;
}

export function isEngineAvailable() {
  return resolveEnginePath() !== null;
}

/** Verilen yol gerçekten çalıştırılabilir mi? */
export function isExecutable(candidate) {
  if (!candidate) return false;
  try {
    fs.accessSync(candidate, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Snapshot girdisini doğrular.
 *
 * ⚠️ Doğrulama BURADA DA yapılıyor (C++ tarafında da var): bozuk bir snapshot
 *    için süreç açmak, spawn maliyetini boşa harcamak ve hata sınıfını
 *    bulanıklaştırmak olurdu.
 */
export function validateSnapshot(snapshot) {
  const issues = [];
  if (!snapshot || typeof snapshot !== 'object') {
    return ['snapshot_not_object'];
  }
  if (snapshot.schemaVersion !== SCHEMA_VERSION) issues.push('schema_version_mismatch');
  if (typeof snapshot.tenantId !== 'string' || !snapshot.tenantId) issues.push('tenant_id_missing');
  if (!Array.isArray(snapshot.pages)) issues.push('pages_not_array');
  else {
    const seen = new Set();
    for (const page of snapshot.pages) {
      if (!page || typeof page !== 'object' || typeof page.documentId !== 'string' || !page.documentId) {
        issues.push('page_document_id_missing');
        break;
      }
      if (seen.has(page.documentId)) { issues.push('duplicate_document_id'); break; }
      seen.add(page.documentId);
    }
  }
  return issues;
}

/**
 * Motoru çalıştırır.
 *
 * @returns {Promise<{ok:boolean, result?:object, degraded:boolean, degradedReason:string|null, exitCode:number|null, durationMs:number}>}
 */
export async function runSiteGraph(snapshot, { timeoutMs = DEFAULT_TIMEOUT_MS, enginePath = null } = {}) {
  const started = Date.now();

  const issues = validateSnapshot(snapshot);
  if (issues.length) {
    throw new AppError(`Site graph girdisi geçersiz: ${issues.join(', ')}`, 400, { issues });
  }

  /* ⚠️ AÇIKÇA VERİLEN YOL DA DENETLENİYOR. Önce yalnız `resolveEnginePath()`
     sonucu kontrol ediliyordu; `OKAMI_SITE_GRAPH_BIN` yanlış ayarlandığında
     spawn ENOENT ile düşüyor ve sebep `spawn_failed` görünüyordu. İkisi de
     degraded üretiyor (sahte başarı yok) ama teşhis yanlış yere bakıyordu:
     "motor çöktü" ile "motor kurulu değil" apayrı iki operasyon sorunu. */
  const candidate = enginePath || resolveEnginePath();
  const binary = isExecutable(candidate) ? candidate : null;
  if (!binary) {
    // ⚠️ MOTOR YOKSA SAHTE BAŞARI ÜRETİLMEZ. Çağıran bunu AnalysisRun'a
    //    DEGRADED olarak yazacak ve panel açıkça gösterecek.
    return {
      ok: false,
      degraded: true,
      degradedReason: 'engine_unavailable',
      exitCode: null,
      durationMs: Date.now() - started,
    };
  }

  const input = JSON.stringify(snapshot);
  if (Buffer.byteLength(input) > MAX_INPUT_BYTES) {
    return {
      ok: false,
      degraded: true,
      degradedReason: 'input_too_large',
      exitCode: null,
      durationMs: Date.now() - started,
    };
  }

  return new Promise((resolve) => {
    let child;
    try {
      // ⚠️ shell:false ve ARGÜMANSIZ: veri yalnız stdin'den.
      child = spawn(binary, [], {
        shell: false,
        stdio: ['pipe', 'pipe', 'pipe'],
        // Ortam DEĞİŞKENLERİ TAŞINMIYOR: motorun hiçbirine ihtiyacı yok ve
        // sırların çocuk sürece sızmasının anlamı yok.
        env: { PATH: '/usr/bin:/bin' },
      });
    } catch (err) {
      logger.warn('[site-graph] motor başlatılamadı', { message: err?.message });
      resolve({
        ok: false, degraded: true, degradedReason: 'spawn_failed',
        exitCode: null, durationMs: Date.now() - started,
      });
      return;
    }

    const stdoutChunks = [];
    let stdoutBytes = 0;
    let stderrText = '';
    let settled = false;
    let killedReason = null;

    const finish = (payload) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ ...payload, durationMs: Date.now() - started });
    };

    const timer = setTimeout(() => {
      killedReason = 'timeout';
      // SIGKILL: motor hesap ortasında takılıysa nazik sinyal işe yaramayabilir.
      try { child.kill('SIGKILL'); } catch { /* zaten ölmüş */ }
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      stdoutBytes += chunk.length;
      if (stdoutBytes > MAX_OUTPUT_BYTES) {
        killedReason = 'output_too_large';
        try { child.kill('SIGKILL'); } catch { /* zaten ölmüş */ }
        return;
      }
      stdoutChunks.push(chunk);
    });

    child.stderr.on('data', (chunk) => {
      // stderr SINIRLI tutuluyor: motor bir döngüde log basarsa bellek şişmesin.
      if (stderrText.length < MAX_STDERR_BYTES) {
        stderrText += chunk.toString('utf8').slice(0, MAX_STDERR_BYTES - stderrText.length);
      }
    });

    child.on('error', (err) => {
      logger.warn('[site-graph] süreç hatası', { message: err?.message });
      finish({ ok: false, degraded: true, degradedReason: 'spawn_failed', exitCode: null });
    });

    child.on('close', (code, signal) => {
      if (killedReason) {
        finish({ ok: false, degraded: true, degradedReason: killedReason, exitCode: null });
        return;
      }
      if (signal) {
        // ⚠️ Sinyalle ölmek = ÇÖKME (SIGSEGV/SIGABRT dâhil). Kuyruk işini
        //    düşürmüyoruz; sonucu degraded işaretliyoruz.
        logger.warn('[site-graph] motor sinyalle sonlandı', { signal });
        finish({ ok: false, degraded: true, degradedReason: 'engine_crashed', exitCode: null });
        return;
      }
      if (code !== 0) {
        finish({
          ok: false,
          degraded: true,
          degradedReason: EXIT_CODES[code] || `exit_${code}`,
          exitCode: code,
        });
        return;
      }

      const raw = Buffer.concat(stdoutChunks).toString('utf8');
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        // ⚠️ Sıfır çıkış koduyla BOZUK JSON: sözleşme ihlali. "Başarılı" saymak
        //    en tehlikeli hâl olurdu.
        finish({ ok: false, degraded: true, degradedReason: 'malformed_output', exitCode: 0 });
        return;
      }

      if (!parsed || typeof parsed !== 'object' || parsed.schemaVersion !== SCHEMA_VERSION) {
        finish({ ok: false, degraded: true, degradedReason: 'schema_version_mismatch', exitCode: 0 });
        return;
      }

      finish({ ok: true, result: parsed, degraded: false, degradedReason: null, exitCode: 0 });
    });

    // Girdiyi yaz ve kapat.
    child.stdin.on('error', () => { /* motor erken kapandıysa EPIPE; close olayı karar verir */ });
    child.stdin.end(input, 'utf8');
  });
}

export default {
  SCHEMA_VERSION,
  DEFAULT_TIMEOUT_MS,
  MAX_INPUT_BYTES,
  MAX_OUTPUT_BYTES,
  EXIT_CODES,
  engineCandidates,
  resolveEnginePath,
  isEngineAvailable,
  validateSnapshot,
  runSiteGraph,
};
