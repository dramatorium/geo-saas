/**
 * /mcp — durumsuz MCP (Streamable HTTP, JSON yanıt). AI ajanları için tek uç.
 * POST: JSON-RPC isteği (tekil veya batch). GET: 405 (SSE akışı yok).
 */

import { Router } from 'express';
import { handleRpc } from '../services/mcp/server.js';

const router = Router();

router.post('/', async (req, res) => {
  const body = req.body;
  try {
    if (Array.isArray(body)) {
      const out = (await Promise.all(body.map(handleRpc))).filter(Boolean);
      return out.length ? res.json(out) : res.status(202).end();
    }
    const out = await handleRpc(body);
    return out ? res.json(out) : res.status(202).end();
  } catch {
    return res.status(500).json({ jsonrpc: '2.0', id: null, error: { code: -32603, message: 'Internal error' } });
  }
});

router.get('/', (_req, res) =>
  res.set('Allow', 'POST').status(405).json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Durumsuz MCP: POST kullanın (SSE akışı yok).' } }),
);

export default router;
