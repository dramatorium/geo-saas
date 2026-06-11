import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pluginPath = path.join(ROOT, 'wp-plugin', 'geo-saas-injector', 'geo-saas-injector.php');

test('WordPress tek tıkla içerik yayını onay, yetki ve nonce kapılarını korur', () => {
  const plugin = readFileSync(pluginPath, 'utf8');
  assert.match(plugin, /geo_saas_publish_approved_content_draft/);
  assert.match(plugin, /current_user_can\('publish_pages'\)/);
  assert.match(plugin, /wp_verify_nonce/);
  assert.match(plugin, /\(\$draft\['status'\] \?\? ''\) === 'APPROVED'/);
});

test('WordPress tek tıkla yayın tekrar post üretmez ve sonucu Edge API’ye bildirir', () => {
  const plugin = readFileSync(pluginPath, 'utf8');
  assert.match(plugin, /'_geo_saas_content_draft_id'/);
  assert.match(plugin, /'post_status'\s*=>\s*'publish'/);
  assert.match(plugin, /\/content-drafts\/.*\/published/);
  assert.match(plugin, /Önerilen hedef sayfa/);
});
