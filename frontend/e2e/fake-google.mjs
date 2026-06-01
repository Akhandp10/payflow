// Plays Google's part of the login for browser tests, and Hookline's part for webhooks (POST /events). Never use it with a real deployment.
// Like the real one, it checks the client secret and PKCE, and signs the ID token.
import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { createServer } from 'node:http';

const PORT = 9400;
const ISSUER = `http://localhost:${PORT}`;
const CLIENT_ID = 'fake-client';
const CLIENT_SECRET = 'fake-secret';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const grants = new Map();
const base64url = (value) => Buffer.from(value).toString('base64url');
const escape = (text) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function idToken({ nonce, email, sub, verified }) {
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: ISSUER, aud: CLIENT_ID, sub, email, email_verified: verified, nonce, iat: now, exp: now + 3600 };
  const content = `${base64url('{"alg":"RS256","kid":"1"}')}.${base64url(JSON.stringify(claims))}`;
  return `${content}.${sign('sha256', Buffer.from(content), privateKey).toString('base64url')}`;
}

const page = (query) => `<!doctype html><title>Fake Google</title><h1>Fake Google</h1>
<form action="/agree">
  ${[...query].map(([name, value]) => `<input type="hidden" name="${escape(name)}" value="${escape(value)}">`).join('')}
  <label>Email <input name="email" value="new.user@gmail.com"></label>
  <label>Account ID <input name="sub" value="google-1"></label>
  <label><input type="checkbox" name="verified" checked> Email is verified</label>
  <button>Continue</button> <button formaction="/cancel">Cancel</button>
</form>`;

createServer(async (request, response) => {
  const { pathname, searchParams: query } = new URL(request.url, ISSUER);
  const send = (status, type, body) => response.writeHead(status, { 'Content-Type': type }).end(body);
  const goBack = (answer) => {
    const params = new URLSearchParams({ ...answer, state: query.get('state') });
    response.writeHead(302, { Location: `${query.get('redirect_uri')}?${params}` }).end();
  };

  if (pathname === '/authorize') return send(200, 'text/html', page(query));
  if (pathname === '/cancel') return goBack({ error: 'access_denied' });
  if (pathname === '/agree') {
    const code = randomUUID();
    grants.set(code, {
      challenge: query.get('code_challenge'),
      nonce: query.get('nonce'),
      email: query.get('email'),
      sub: query.get('sub'),
      verified: query.has('verified'),
    });
    return goBack({ code });
  }
  if (pathname === '/certs') {
    return send(200, 'application/json', JSON.stringify({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: '1' }] }));
  }
  if (pathname === '/events') {
    let body = '';
    for await (const chunk of request) body += chunk;
    // Payments of exactly 503 rupees are refused, so a test can see a webhook that is retried
    return send(/"amount":\s*50300\b/.test(body) ? 503 : 202, 'text/plain', '');
  }
  if (pathname === '/token') {
    let body = '';
    for await (const chunk of request) body += chunk;
    const form = new URLSearchParams(body);
    const grant = grants.get(form.get('code'));
    grants.delete(form.get('code'));
    const login = `Basic ${Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString('base64')}`;
    const verifier = createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url');
    if (!grant || request.headers.authorization !== login || verifier !== grant.challenge) {
      return send(400, 'application/json', '{"error":"invalid_grant"}');
    }
    const answer = { access_token: 'fake', token_type: 'Bearer', expires_in: 3600, id_token: idToken(grant) };
    return send(200, 'application/json', JSON.stringify(answer));
  }
  return send(404, 'text/plain', 'Not found');
}).listen(PORT);
