import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { createCompanyMailServer } from './server.mjs';

const token = 'fixture-only-token-abcdefghijklmnopqrstuvwxyz';
const email = 'worker@example.test';
const payload = {
  requestId: `${Date.now()}-0123456789abcdef0123456789abcdef`,
  to: email,
  subject: '회의 메모',
  filename: '회의-메모.md',
  content: '# 회의 메모\n\n- 결정 사항\n',
};

test('the relay authenticates the device and restricts recipients before contacting the mail provider', async t => {
  const requests = [];
  const server = createCompanyMailServer({
    GEO_COMPANY_MAIL_FROM: 'notes@example.test',
    GEO_COMPANY_MAIL_TOKEN: token,
    GEO_COMPANY_MAIL_RECIPIENTS: email,
    RESEND_API_KEY: 'mock-key',
  }, async (url, options) => {
    requests.push({ url, options });
    return Response.json({ id: 'fake-delivery-id' });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}/company-mail`;
  const send = (body, authorization = token) => fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'capacitor://localhost',
      Authorization: `Bearer ${authorization}`,
    },
    body: JSON.stringify(body),
  });

  const preflight = await fetch(url, { method: 'OPTIONS', headers: { Origin: 'capacitor://localhost' } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'capacitor://localhost');
  await preflight.text();

  const denied = await send(payload, 'wrong-token');
  assert.equal(denied.status, 401);
  await denied.text();
  const wrongRecipient = await send({ ...payload, to: 'other@example.test' });
  assert.equal(wrongRecipient.status, 403);
  await wrongRecipient.text();
  const invalid = await send({ ...payload, filename: '../work.md' });
  assert.equal(invalid.status, 400);
  await invalid.text();
  const expired = await send({ ...payload, requestId: `${Date.now() - 24 * 60 * 60 * 1000}-0123456789abcdef0123456789abcdef` });
  assert.equal(expired.status, 409);
  await expired.text();
  assert.equal(requests.length, 0);

  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await send(payload);
    assert.equal(response.status, 202);
    assert.deepEqual(await response.json(), { id: 'fake-delivery-id' });
  }
  assert.equal(requests.length, 2);
  assert.equal(requests[0].options.headers['Idempotency-Key'], `geogiseo/${payload.requestId}`);
  assert.equal(requests[0].options.body, requests[1].options.body);
  assert.deepEqual(requests[0].options.headers, requests[1].options.headers);
  const message = JSON.parse(requests[0].options.body);
  assert.deepEqual(message.to, [email]);
  assert.equal(message.subject, '[GEOgiseo] 회의 메모');
  assert.equal(message.text, payload.content);
  assert.equal(message.attachments[0].filename, payload.filename);
  assert.equal(Buffer.from(message.attachments[0].content, 'base64').toString('utf8'), payload.content);
});
