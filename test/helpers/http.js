/**
 * Tiny Express req/res stubs for exercising controllers directly (no socket).
 */

export function mockReq({ body = {}, params = {}, query = {}, headers = {}, user, ip = '127.0.0.1', method = 'POST', originalUrl = '/' } = {}) {
  const lowerHeaders = {};
  for (const [k, v] of Object.entries(headers)) lowerHeaders[k.toLowerCase()] = v;
  return {
    body,
    params,
    query,
    headers: lowerHeaders,
    user,
    ip,
    method,
    originalUrl,
    get(name) { return lowerHeaders[String(name).toLowerCase()]; },
  };
}

export function mockRes() {
  const res = {
    statusCode: 200,
    body: undefined,
    headers: {},
    finished: false,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; this.finished = true; return this; },
    send(payload) { this.body = payload; this.finished = true; return this; },
    type() { return this; },
    setHeader(k, v) { this.headers[k] = v; return this; },
    redirect(code, url) { this.statusCode = typeof code === 'number' ? code : 302; this.redirectedTo = typeof code === 'number' ? url : code; this.finished = true; return this; },
  };
  return res;
}

/** Run a `next(err)`-style middleware and capture whatever it passed to next. */
export async function runMiddleware(mw, req, res) {
  return new Promise((resolve) => {
    mw(req, res, (err) => resolve(err));
  });
}
