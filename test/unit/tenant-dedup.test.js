import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hostKey, sameSite, findCrossWorkspaceDuplicates } from '../../services/tenantDedup.js';

test('hostKey: www/protokol/trailing-slash normalize eder, geçersizde ""', () => {
  assert.equal(hostKey('https://www.LagantYapi.com/'), 'lagantyapi.com');
  assert.equal(hostKey('lagantyapi.com'), 'lagantyapi.com');
  assert.equal(hostKey('http://lagantyapi.com/iletisim?a=1'), 'lagantyapi.com');
  assert.equal(hostKey(''), '');
  assert.equal(hostKey('   '), '');
  assert.equal(hostKey(null), '');
});

test('sameSite: protokol/www farkına rağmen aynı siteyi yakalar', () => {
  assert.equal(sameSite('https://www.x.com', 'http://x.com/'), true);
  assert.equal(sameSite('https://x.com', 'https://y.com'), false);
  assert.equal(sameSite('', 'https://x.com'), false);
});

test('findCrossWorkspaceDuplicates: yalnız >1 workspace\'e yayılan host\'ları döndürür', () => {
  const tenants = [
    { id: 't1', name: 'A', url: 'https://lagantyapi.com', workspaceId: 'ws1' },
    { id: 't2', name: 'A2', url: 'https://www.lagantyapi.com/', workspaceId: 'ws2' },
    { id: 't3', name: 'A3', url: 'http://lagantyapi.com', workspaceId: null },
    { id: 't4', name: 'B', url: 'https://baska.com', workspaceId: 'ws1' },
    // aynı workspace'te aynı host (upsert ile zaten tekil) → cross-workspace DEĞİL
    { id: 't5', name: 'C', url: 'https://tek.com', workspaceId: 'ws9' },
    { id: 't6', name: 'C2', url: 'https://tek.com', workspaceId: 'ws9' },
  ];
  const groups = findCrossWorkspaceDuplicates(tenants);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].host, 'lagantyapi.com');
  assert.equal(groups[0].count, 3);
  assert.equal(groups[0].workspaceCount, 3);
});

test('findCrossWorkspaceDuplicates: boş/geçersiz girdi güvenli', () => {
  assert.deepEqual(findCrossWorkspaceDuplicates([]), []);
  assert.deepEqual(findCrossWorkspaceDuplicates(null), []);
  assert.deepEqual(findCrossWorkspaceDuplicates([{ url: '' }, { url: 'bad' }]), []);
});
