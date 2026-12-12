import { config, send, rateOk, clientIp, readJson } from './_lib.js';
import { PERSONAS } from './_personas.js';

const ID_RE = /^[a-z0-9_]{1,40}$/;
const LIMIT = Number(process.env.CHAT_LIMIT_PER_HOUR || 60);
const GEMINI_MODELS = (process.env.GEMINI_MODEL || 'gemini-3.5-flash,gemini-3.1-flash-lite,gemini-3.8-flash,gemini-3.1-pro-preview').split(',').map(s => s.trim()).filter(Boolean);

// Leave five seconds of the 60 s function budget for platform overhead.
const BUDGET_MS = 55_000;

function attemptSignal(deadline, cap) {
  const remaining = Math.floor(deadline - performance.now());
  if (remaining <= 0) throw new DOMException('Deadline exceeded', 'TimeoutError');
  return AbortSignal.timeout(Math.min(remaining, cap));
}

function checkStatus(response) {
  if (response.ok) return;
  const status = response.status;
  // Never forward a rejected request to a different provider.
  const retryable = status >= 500 || status === 408;
  throw Object.assign(new Error('upstream_error'), { status, retryable });
}

async function viaBridge(c, agent_id, messages, deadline, fallback) {
  const payload = { agent_id, messages };
  if (process.env.CHAT_MODEL) payload.model = process.env.CHAT_MODEL;
  const r = await fetch(c.url + '/v1/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + c.token },
    body: JSON.stringify(payload),
    signal: attemptSignal(deadline, fallback ? 35000 : BUDGET_MS),
  });
  checkStatus(r);
  const d = await r.json();
  if (typeof d?.reply !== 'string' || !d.reply.trim()) throw new Error('invalid_reply');
  return d.reply;
}

async function viaGemini(agent_id, messages, deadline) {
  const key = process.env.GEMINI_API_KEY;
  const sys = PERSONAS[agent_id] || PERSONAS.staff_a;
  const contents = messages.map(m => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));
  let lastErr = null;
  for (const model of GEMINI_MODELS) {
    const signal = attemptSignal(deadline, 20000);
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: sys }] },
          contents,
          generationConfig: { maxOutputTokens: 600, temperature: 0.7 },
        }),
        signal,
      });
      // A model may be unavailable while another configured model works.
      if (r.status === 404) { lastErr = new Error('unknown_model'); continue; }
      checkStatus(r);
      const d = await r.json();
      const txt = d.candidates && d.candidates[0] && d.candidates[0].content &&
        (d.candidates[0].content.parts || []).map(p => p.text || '').join('').trim();
      if (txt) return txt;
      lastErr = new Error('gemini_empty');
    } catch (e) {
      if (e.retryable === false) throw e;
      lastErr = e;
    }
  }
  throw lastErr || new Error('gemini_unavailable');
}

export default async function handler(req, res) {
  const started = performance.now();
  const deadline = started + BUDGET_MS;
  if (req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed' });
  const c = config();
  const hasGemini = !!process.env.GEMINI_API_KEY;
  if (!c.ok && !hasGemini) return send(res, 503, { error: 'not_configured' });
  const allowed = process.env.ALLOWED_ORIGIN;
  if (allowed && req.headers.origin && req.headers.origin !== allowed) return send(res, 403, { error: 'origin_not_allowed' });
  if (!rateOk(clientIp(req), LIMIT)) return send(res, 429, { error: 'rate_limited' });
  let body;
  try {
    body = await readJson(req);
  } catch (e) {
    if (e.message === 'payload_too_large') return send(res, 413, { error: 'payload_too_large' });
    return send(res, 400, { error: 'bad_json' });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return send(res, 400, { error: 'bad_json' });
  }
  const agent_id = String(body.agent_id || '');
  if (!ID_RE.test(agent_id)) return send(res, 400, { error: 'bad_agent_id' });
  const messages = (Array.isArray(body.messages) ? body.messages : []).slice(-12)
    .filter(m => m && (m.role === 'user' || m.role === 'assistant'))
    .map(m => ({ role: m.role, content: String(m.content || '').slice(0, 2000) }));
  if (!messages.length || messages[messages.length - 1].role !== 'user') return send(res, 400, { error: 'bad_messages' });
  if (!c.ok && !PERSONAS[agent_id]) return send(res, 400, { error: 'unknown_agent' });
  let backend = c.ok ? 'bridge' : 'gemini';
  try {
    if (c.ok) {
      try {
        const reply = await viaBridge(c, agent_id, messages, deadline, hasGemini);
        return send(res, 200, { reply });
      } catch (e) {
        if (!hasGemini || e.retryable === false) throw e;
        backend = 'gemini';
      }
    }
    return send(res, 200, { reply: await viaGemini(agent_id, messages, deadline) });
  } catch (e) {
    const timeout = e.name === 'TimeoutError' || performance.now() >= deadline;
    const status = timeout ? 504 : e.status === 429 ? 429 : 502;
    const error = timeout ? 'upstream_timeout' : status === 429 ? 'rate_limited' : 'upstream_error';
    return send(res, status, { error });
  } finally {
    console.info(JSON.stringify({
      event: 'chat_result', backend, fallback: c.ok && backend === 'gemini',
      status: res.statusCode, duration_ms: Math.round(performance.now() - started),
    }));
  }
}
