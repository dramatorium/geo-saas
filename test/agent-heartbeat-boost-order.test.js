import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const heartbeatPath = path.join(ROOT, 'services', 'scheduler', 'agentHeartbeat.js');

/* ⚠️ SIRA KİLİDİ (değişmedi): Boost etkisi ÖNCE ölçülüyor ki stop-loss ve başarılı
   stratejinin genişletilmesi aynı turda trend kararına girsin.
   ⚠️ ARANAN ÇAĞRI DEĞİŞTİ (08-14 ürün kararı): nöbet artık ham
   `runTenantBoostVerification`ı çağırmıyor, plan/paket kapısını taşıyan
   `otonomBoostDogrulama`yı çağırıyor ("öncesi ve sonrası" SEO paketinde kapalı).
   Ham çağrının geri gelmediğini `test/seo-paketi-olcum.test.js` içindeki statik
   nöbetçi ayrıca doğruluyor. */
test('haftalık ajan önce Boost etkisini ölçer, sonra cooldown ve stop-loss kararı verir', () => {
  const source = readFileSync(heartbeatPath, 'utf8');
  const verifyAt = source.indexOf('otonomBoostDogrulama(t.id)');
  const trendAt = source.indexOf('await detectAndAct(tenant.id');
  assert.ok(verifyAt > -1, 'Boost doğrulama adımı nöbetten kalkmış');
  assert.ok(trendAt > -1);
  assert.ok(verifyAt < trendAt);
});
