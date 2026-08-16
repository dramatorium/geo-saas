import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = path.join(ROOT, 'wp-plugin', 'geo-saas-injector');
const ZIP = path.join(ROOT, 'public', 'downloads', 'geo-saas-injector.zip');
const PREFIX = 'geo-saas-injector/';

function sourceFiles(dir = SOURCE, prefix = '') {
  const files = [];
  for (const name of readdirSync(dir).sort()) {
    if (name === '.DS_Store') continue;
    const absolute = path.join(dir, name);
    const relative = path.posix.join(prefix, name);
    if (statSync(absolute).isDirectory()) files.push(...sourceFiles(absolute, relative));
    else files.push(relative);
  }
  return files;
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

test('dağıtılan WordPress ZIP kaynak eklentiyle dosya-dosya aynıdır', () => {
  const expected = sourceFiles();
  const entries = execFileSync('unzip', ['-Z1', ZIP], { encoding: 'utf8' })
    .split(/\r?\n/)
    .filter((entry) => entry && !entry.endsWith('/'))
    .map((entry) => entry.startsWith(PREFIX) ? entry.slice(PREFIX.length) : entry)
    .sort();

  assert.deepEqual(entries, expected, 'paket içeriği kaynak eklentiyle drift etmemeli');
  for (const relative of expected) {
    const packaged = execFileSync('unzip', ['-p', ZIP, `${PREFIX}${relative}`]);
    const source = readFileSync(path.join(SOURCE, relative));
    assert.equal(sha256(packaged), sha256(source), `${relative} paket içinde güncel değil`);
  }
});

test('eklenti header sürümü ile readme Stable tag aynıdır', () => {
  const plugin = readFileSync(path.join(SOURCE, 'geo-saas-injector.php'), 'utf8');
  const readme = readFileSync(path.join(SOURCE, 'readme.txt'), 'utf8');
  const version = plugin.match(/^\s*\* Version:\s*([^\s]+)\s*$/m)?.[1];
  const stable = readme.match(/^Stable tag:\s*([^\s]+)\s*$/m)?.[1];
  assert.ok(version, 'plugin Version header gerekli');
  assert.equal(stable, version, 'readme Stable tag plugin sürümüyle aynı olmalı');
});
