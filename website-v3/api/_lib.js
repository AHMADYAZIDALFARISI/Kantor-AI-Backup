// Utilitas bersama untuk proxy kantor-bridge. Token hanya dibaca dari env server.
export function config() {
  const url = (process.env.BRIDGE_URL || '').replace(/\/+$/, '');
  const token = process.env.BRIDGE_TOKEN || '';
  return { url, token, ok: !!(url && token) };
}

// Rate limit per IP (best effort, per instance serverless). Lihat docs/DEPLOY_MUSE.md.
const hits = new Map();
export function rateOk(ip, limit, windowMs = 3600_000) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter(t => now - t < windowMs);
  if (arr.length >= limit) { hits.set(ip, arr); return false; }
  arr.push(now); hits.set(ip, arr);
  if (hits.size > 5000) {
    for (const [k, v] of hits) {
      const f = v.filter(t => now - t < windowMs);
      if (f.length) hits.set(k, f); else hits.delete(k);
    }
  }
  return true;
}

export function clientIp(req) {
  const xf = req.headers['x-forwarded-for'];
  return (Array.isArray(xf) ? xf[0] : (xf || '')).split(',')[0].trim() || req.socket?.remoteAddress || 'unknown';
}

export function send(res, code, obj) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(obj));
}

export async function readJson(req, max = 64_000) {
  const checkSize = size => {
    if (size > max) throw new Error('payload_too_large');
  };
  const body = req.body;
  if (body !== undefined) {
    if (typeof body === 'string' || Buffer.isBuffer(body)) {
      checkSize(Buffer.byteLength(body));
      return JSON.parse(body.toString());
    }
    // A platform parser has already discarded wire formatting.
    checkSize(Buffer.byteLength(JSON.stringify(body)));
    return body;
  }

  const chunks = [];
  let size = 0;
  // Preserve the socket so the handler can send 413 on early exit.
  const stream = req.iterator?.({ destroyOnReturn: false }) ?? req;
  for await (const chunk of stream) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += bytes.length;
    checkSize(size);
    chunks.push(bytes);
  }
  return size ? JSON.parse(Buffer.concat(chunks, size).toString('utf8')) : {};
}
