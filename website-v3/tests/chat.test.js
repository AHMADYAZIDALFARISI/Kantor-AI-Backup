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
