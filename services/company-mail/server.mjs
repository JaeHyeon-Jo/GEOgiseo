import { createServer } from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const endpoint = '/company-mail';
const appOrigin = 'capacitor://localhost';
const maxRequestBytes = 1024 * 1024;
const maxContentBytes = 512 * 1024;
const retryWindowMs = 23 * 60 * 60 * 1000;
const emailPattern = /^[^\s@,;<>]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;
const requestIdPattern = /^(\d{13})-[a-f0-9]{32}$/;

const digest = value => createHash('sha256').update(value).digest();

function readConfiguration(env) {
  const from = env.GEO_COMPANY_MAIL_FROM?.trim();
  const token = env.GEO_COMPANY_MAIL_TOKEN?.trim();
  const apiKey = env.RESEND_API_KEY?.trim();
  const recipients = (env.GEO_COMPANY_MAIL_RECIPIENTS ?? '').split(',')
    .map(address => address.trim().toLowerCase()).filter(Boolean);
  if (!from || !emailPattern.test(from) || !token || !/^[A-Za-z0-9_-]{32,256}$/.test(token) || !apiKey ||
      !recipients.length || !recipients.every(address => emailPattern.test(address))) {
    throw new Error('Configure GEO_COMPANY_MAIL_FROM, GEO_COMPANY_MAIL_RECIPIENTS, GEO_COMPANY_MAIL_TOKEN and RESEND_API_KEY.');
  }
  return { from, token, apiKey, recipients: new Set(recipients) };
}

function reply(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function readMessage(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maxRequestBytes) {
      req.resume();
      return null;
    }
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export function createCompanyMailServer(env, sendRequest = fetch) {
  const config = readConfiguration(env);
  const authorization = digest(`Bearer ${config.token}`);

  return createServer({ requestTimeout: 20_000 }, async (req, res) => {
    if (req.url === '/health' && req.method === 'GET') return reply(res, 200, { ok: true });
    if (req.url !== endpoint) return reply(res, 404, { error: 'not_found' });
    if (req.headers.origin === appOrigin) {
      res.setHeader('Access-Control-Allow-Origin', appOrigin);
      res.setHeader('Vary', 'Origin');
    }
    if (req.method === 'OPTIONS' && req.headers.origin === appOrigin) {
      res.writeHead(204, {
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      });
      return res.end();
    }
    if (req.method !== 'POST') return reply(res, 405, { error: 'method_not_allowed' });
    if (!timingSafeEqual(digest(req.headers.authorization ?? ''), authorization)) {
      req.resume();
      return reply(res, 401, { error: 'unauthorized' });
    }

    let message;
    try {
      message = await readMessage(req);
    } catch {
      return reply(res, 400, { error: 'invalid_request' });
    }
    if (message === null) return reply(res, 413, { error: 'message_too_large' });
    const { requestId, to, subject, filename, content } = message;
    const requestTime = typeof requestId === 'string' && requestIdPattern.exec(requestId);
    if (!requestTime || typeof to !== 'string' || !emailPattern.test(to) ||
        typeof subject !== 'string' || !subject.trim() || subject.length > 200 || /[\x00-\x1f\x7f]/.test(subject) ||
        typeof filename !== 'string' || !/^[\p{L}\p{N}-]{1,100}\.md$/u.test(filename) ||
        typeof content !== 'string' || !content.trim()) {
      return reply(res, 400, { error: 'invalid_request' });
    }
    if (!config.recipients.has(to.toLowerCase())) return reply(res, 403, { error: 'recipient_not_allowed' });
    if (Buffer.byteLength(content) > maxContentBytes) return reply(res, 413, { error: 'message_too_large' });
    if (Date.now() - Number(requestTime[1]) >= retryWindowMs || Number(requestTime[1]) > Date.now() + 60_000) {
      return reply(res, 409, { error: 'request_expired' });
    }

    try {
      const result = await sendRequest('https://api.resend.com/emails', {
        method: 'POST',
        redirect: 'error',
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': `geogiseo/${requestId}`,
        },
        body: JSON.stringify({
          from: config.from,
          to: [to.toLowerCase()],
          subject: `[GEOgiseo] ${subject}`,
          text: content,
          attachments: [{ filename, content: Buffer.from(content, 'utf8').toString('base64') }],
        }),
        signal: AbortSignal.timeout(12_000),
      });
      if (!result.ok) return reply(res, 502, { error: 'provider_rejected' });
      const { id } = await result.json();
      if (typeof id !== 'string' || !id) return reply(res, 502, { error: 'provider_unavailable' });
      return reply(res, 202, { id });
    } catch {
      return reply(res, 502, { error: 'provider_unavailable' });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const host = process.env.GEO_COMPANY_MAIL_HOST ?? '127.0.0.1';
  const port = Number(process.env.GEO_COMPANY_MAIL_PORT ?? 8787);
  createCompanyMailServer(process.env).listen(port, host, () => {
    console.log(`GEOgiseo mail server listening on ${host}:${port}`);
  });
}
