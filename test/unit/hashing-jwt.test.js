/**
 * Credential hashing + JWT signing primitives.
 * Raw edge keys / auth tokens must never be stored; only stable SHA-256 hashes.
 * JWTs must carry the workspace claim that RBAC depends on.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { hashEdgeApiKey } from '../../services/edgeApiKeys.js';
import { hashAuthToken } from '../../services/authTokens.js';
import { signToken } from '../../middleware/auth.js';

test('hashEdgeApiKey is deterministic and not the raw value', () => {
  const raw = 'geo_edge_secretvalue';
  assert.equal(hashEdgeApiKey(raw), hashEdgeApiKey(raw));
  assert.notEqual(hashEdgeApiKey(raw), raw);
  assert.match(hashEdgeApiKey(raw), /^[a-f0-9]{64}$/);
});

test('different inputs hash differently (edge + auth)', () => {
  assert.notEqual(hashEdgeApiKey('a'), hashEdgeApiKey('b'));
  assert.notEqual(hashAuthToken('a'), hashAuthToken('b'));
});

test('hashAuthToken handles empty/nullish without throwing', () => {
  assert.match(hashAuthToken(''), /^[a-f0-9]{64}$/);
  assert.match(hashAuthToken(null), /^[a-f0-9]{64}$/);
});

test('signToken embeds sub/role/workspaceId/email and verifies', () => {
  const token = signToken({
    id: 'u1',
    role: 'CLIENT',
    workspaceId: 'ws1',
    email: 'a@b.co',
    sessionVersion: 4,
  });
  const decoded = jwt.verify(token, process.env.JWT_SECRET);
  assert.equal(decoded.sub, 'u1');
  assert.equal(decoded.role, 'CLIENT');
  assert.equal(decoded.workspaceId, 'ws1');
  assert.equal(decoded.email, 'a@b.co');
  assert.equal(decoded.sessionVersion, 4);
});

test('signToken null workspaceId for global ADMIN', () => {
  const token = signToken({ id: 'admin', role: 'ADMIN', email: 'admin@x.co' });
  const decoded = jwt.verify(token, process.env.JWT_SECRET);
  assert.equal(decoded.workspaceId, null);
});
