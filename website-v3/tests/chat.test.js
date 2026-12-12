import http from "node:http";
import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { readJson } from '../api/_lib.js';
import chat from '../api/chat.js';

const text = '{"message":"Kopi ☕"}';
const bytes = Buffer.from(text);
test('UTF-8 survives every byte split at the exact limit', async () => {
  for (let i = 1; i < bytes.length; i++) {
    const req = Readable.from([bytes.subarray(0, i), bytes.subarray(i)]);
    assert.deepEqual(await readJson(req, bytes.length), JSON.parse(text));
  }
});

for (const [name, make] of Object.entries({
  stream: () => Readable.from([bytes]),
  buffer: () => ({ body: bytes }),
  string: () => ({ body: text }),
  parsed: () => ({ body: JSON.parse(text) }),
})) {
  test(name + ' accepts the limit and rejects one byte over', async () => {
    await assert.rejects(readJson(make(), bytes.length - 1), /payload_too_large/);
    assert.deepEqual(await readJson(make(), bytes.length), JSON.parse(text));
  });
}

async function post(t, body) {
  t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('unexpected upstream request');
  });
  const req = { method: 'POST', headers: {}, body };
  const res = { setHeader() {}, end(data) { this.data = JSON.parse(data); } };
  await chat(req, res);
  assert.equal(fetch.mock.callCount(), 0);
  return [res.statusCode, res.data];
}

// Isolated test worker, synthetic configuration only.
process.env.BRIDGE_URL = 'https://bridge.invalid';
process.env.BRIDGE_TOKEN = 'fixture';

test('oversize requests return 413 without calling a provider', async t => {
  assert.deepEqual(await post(t, { note: 'x'.repeat(64001) }), [413, { error: 'payload_too_large' }]);
});
test('malformed JSON returns 400', async t => {
  assert.deepEqual(await post(t, '{'), [400, { error: 'bad_json' }]);
});
test('JSON null returns 400', async t => {
  assert.deepEqual(await post(t, 'null'), [400, { error: 'bad_json' }]);
});

test('an oversized stream still receives a complete HTTP 413', async t => {
  const server = http.createServer(chat);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const response = await fetch('http://127.0.0.1:' + server.address().port, {
    method: 'POST', body: JSON.stringify({ text: 'a'.repeat(70000) }),
  });
  assert.equal(response.status, 413);
  assert.deepEqual(await response.json(), { error: 'payload_too_large' });
});

test('valid user text reaches a simulated bridge intact', async t => {
  const send = t.mock.method(globalThis, 'fetch', async (_url, options) => {
    assert.deepEqual(JSON.parse(options.body).messages, [{ role: 'user', content: 'Kopi ☕' }]);
    return Response.json({ reply: 'Siap' });
  });
  const body = { agent_id: 'demo', messages: [{ role: 'user', content: 'Kopi ☕' }] };
  const res = { setHeader() {}, end(data) { this.data = JSON.parse(data); } };
  await chat({ method: 'POST', headers: {}, body }, res);
  assert.equal(send.mock.callCount(), 1);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.data, { reply: 'Siap' });
});

async function bridgeRequest(t, upstream, fallback = false) {
  if (fallback) process.env.GEMINI_API_KEY = 'test-only';
  else delete process.env.GEMINI_API_KEY;
  t.after(() => { delete process.env.GEMINI_API_KEY; });
  const mock = t.mock.method(globalThis, 'fetch', upstream);
  const body = { agent_id: 'qa_head', messages: [{ role: 'user', content: 'Kopi' }] };
  const res = { setHeader() {}, end(data) { this.data = JSON.parse(data); } };
  await chat({ method: 'POST', headers: {}, body }, res);
  return [res.statusCode, res.data, mock.mock.callCount()];
}

test('provider diagnostics stay private', async t => {
  const actual = await bridgeRequest(t, async () => Response.json({ error: 'internal diagnostic' }, { status: 500 }));
  assert.deepEqual(actual, [502, { error: 'upstream_error' }, 1]);
});

test('a bridge quota rejection never switches provider', async t => {
  const actual = await bridgeRequest(t, async () => Response.json({}, { status: 429 }), true);
  assert.deepEqual(actual, [429, { error: 'rate_limited' }, 1]);
});

test('a bridge authorization rejection never switches provider', async t => {
  const actual = await bridgeRequest(t, async () => Response.json({}, { status: 403 }), true);
  assert.deepEqual(actual, [502, { error: 'upstream_error' }, 1]);
});

test('a transient failure can still fall back within the shared budget', async t => {
  const actual = await bridgeRequest(t, async url => url.startsWith('https://bridge.invalid')
    ? Response.json({}, { status: 503 })
    : Response.json({ candidates: [{ content: { parts: [{ text: 'OK' }] } }] }), true);
  assert.deepEqual(actual, [200, { reply: 'OK' }, 2]);
});

test('an exhausted deadline stops all attempts', async t => {
  let elapsed = 0;
  t.mock.method(performance, 'now', () => elapsed);
  const actual = await bridgeRequest(t, async () => {
    elapsed = 56000;
    throw new DOMException('fixture timeout', 'TimeoutError');
  }, true);
  assert.deepEqual(actual, [504, { error: 'upstream_timeout' }, 1]);
});

test('a non-string response is not passed to the UI', async t => {
  const actual = await bridgeRequest(t, async () => Response.json({ reply: { bad: true } }));
  assert.deepEqual(actual, [502, { error: 'upstream_error' }, 1]);
});

test('a late fallback only receives the remaining budget and logs metadata', async t => {
  const limits = [];
  let elapsed = 0;
  t.mock.method(performance, 'now', () => elapsed);
  t.mock.method(AbortSignal, 'timeout', ms => {
    limits.push(ms);
    return new AbortController().signal;
  });
  const info = t.mock.method(console, 'info', () => {});
  const actual = await bridgeRequest(t, async url => {
    if (url.startsWith('https://bridge.invalid')) {
      elapsed = 37000;
      throw new DOMException('provider detail', 'TimeoutError');
    }
    return Response.json({}, { status: 429 });
  }, true);
  assert.deepEqual(limits, [35000, 18000]);
  assert.deepEqual(actual, [429, { error: 'rate_limited' }, 2]);
  assert.equal(info.mock.callCount(), 1);
  assert.deepEqual(JSON.parse(info.mock.calls[0].arguments[0]), {
    event: 'chat_result', backend: 'gemini', fallback: true, status: 429, duration_ms: 37000,
  });
});
