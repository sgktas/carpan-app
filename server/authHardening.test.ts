import { afterAll, beforeAll, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { privateKeyToAccount } from 'viem/accounts';
import { AuthRequestLimiter, clientKey } from './authRequestGuard';
import { cleanupAuthRecords, createAuthMaintenance } from './authMaintenance';

const folder = mkdtempSync(join(tmpdir(), 'carpan-auth-hardening-'));
process.env.REFBRIDGE_DB_PATH = join(folder, 'auth.sqlite');
process.env.NODE_ENV = 'test'; process.env.REFVOX_AUTH_MODE = 'live';
process.env.VITE_APP_URL = 'http://127.0.0.1:5173';
process.env.X_CLIENT_ID = 'hardening-client'; process.env.X_CLIENT_SECRET = 'hardening-secret';
process.env.X_LOGIN_ENABLED = 'true';
const { app } = await import('./index');
const { db } = await import('./sqliteDb');
const { createSession, ARC_TESTNET_CHAIN_ID } = await import('./auth');
const wallet = privateKeyToAccount(`0x${'44'.repeat(32)}`);
let server: ReturnType<typeof app.listen>, base: string, cookie: string;
beforeAll(async () => {
  db.run("INSERT INTO users(id,x_id,x_handle,x_display_name,created_at) VALUES('hardening_owner','hardening:x','owner','Owner',?)", [new Date().toISOString()]);
  cookie = `refbridge_session=${createSession('hardening_owner')}`;
  server = app.listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.once('listening', resolve));
  const address = server.address(); if (!address || typeof address === 'string') throw new Error('No test port');
  base = `http://127.0.0.1:${address.port}`;
});
afterAll(async () => {
  await new Promise<void>(resolve => server.close(() => resolve())); db.close();
  const target = resolve(folder); if (!target.startsWith(resolve(tmpdir()) + sep)) throw new Error('Unsafe test cleanup');
  rmSync(target, { recursive: true, force: true });
});
function post(path: string, body: unknown, extra: Record<string, string> = {}) {
  return fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', cookie, ...extra }, body: JSON.stringify(body) });
}

test('bounded limiter keeps active limits, isolates keys and expires them', () => {
  const limiter = new AuthRequestLimiter(2);
  expect(limiter.consume('one', 2, 1000, 100).allowed).toBe(true);
  expect(limiter.consume('one', 2, 1000, 101).allowed).toBe(true);
  expect(limiter.consume('one', 2, 1000, 102)).toEqual({ allowed: false, retryAfter: 1 });
  expect(limiter.consume('two', 2, 1000, 102).allowed).toBe(true);
  // A full map makes room by dropping 'two' (still under its limit), never the exhausted 'one'.
  expect(limiter.consume('three', 2, 1000, 103).allowed).toBe(true);
  expect(limiter.size).toBe(2);
  expect(limiter.consume('one', 2, 1000, 104).allowed).toBe(false);
  expect(limiter.consume('three', 2, 1000, 104).allowed).toBe(true);
  // Every remaining key is exhausted: a new key waits instead of clearing a protection.
  expect(limiter.consume('four', 2, 1000, 105)).toEqual({ allowed: false, retryAfter: 1 });
  expect(limiter.consume('four', 2, 1000, 1103).allowed).toBe(true);
  expect(limiter.size).toBe(1);
});

test('a full limiter drops the unexhausted key that expires first, judged by its own limit', () => {
  const limiter = new AuthRequestLimiter(3);
  limiter.consume('late', 5, 9000, 0); limiter.consume('strict', 1, 1000, 0); limiter.consume('soon', 5, 2000, 0);
  // 'strict' expires first but has reached its own limit of 1, although 1 is far below the caller's 5.
  expect(limiter.consume('new', 5, 9000, 10).allowed).toBe(true);
  expect(limiter.consume('strict', 1, 1000, 11).allowed).toBe(false);
  for (let i = 0; i < 4; i++) expect(limiter.consume('late', 5, 9000, 12).allowed).toBe(true);
  expect(limiter.consume('late', 5, 9000, 13).allowed).toBe(false); // Its earlier count survived the eviction.
});

test('client keys keep IPv4 exact, unwrap mapped IPv4 and share one IPv6 /64', () => {
  expect(clientKey('203.0.113.9')).toBe('203.0.113.9');
  for (const mapped of ['::ffff:203.0.113.9', '::FFFF:203.0.113.9', '::ffff:cb00:7109']) expect(clientKey(mapped)).toBe('203.0.113.9');
  const block = clientKey('2001:db8:1:2::1');
  for (const same of ['2001:db8:1:2:ffff:ffff:ffff:ffff', '2001:0DB8:0001:0002:0:0:0:9', '2001:db8:1:2::abcd%eth0', '2001:db8:1:2::192.0.2.1']) expect(clientKey(same)).toBe(block);
  for (const other of ['2001:db8:1:3::1', '2001:db8:1::2', '::1']) expect(clientKey(other)).not.toBe(block);
  expect(clientKey('2001:db8::1:2:3:4')).toBe(clientKey('2001:db8::'));
  expect(clientKey()).toBe('unknown'); expect(clientKey('')).toBe('unknown'); expect(clientKey('x'.repeat(500)).length).toBeLessThanOrEqual(64);
});

test('one IPv6 /64 cannot multiply its sign-in quota', async () => {
  const start = (ip: string) => fetch(base + '/auth/x/start', { headers: { 'X-Forwarded-For': ip } });
  for (let i = 0; i < 30; i++) expect((await start(`2001:db8:77:1::${i.toString(16)}`)).status).toBe(200);
  expect((await start('2001:db8:77:1:9:9:9:9')).status).toBe(429);
  expect((await start('2001:db8:77:2::1')).status).toBe(200);
});

test('the running API limits the public live reads, serves search engines and leaves other routes alone', async () => {
  const headers = { 'X-Forwarded-For': '198.51.100.77', 'User-Agent': 'Mozilla/5.0 (compatible; Googlebot/2.1)' };
  for (let i = 0; i < 300; i++) expect((await fetch(base + (i % 2 ? '/arc/deployments?limit=1' : '/ecosystem'), { headers })).status).toBe(200);
  const limited = await fetch(base + '/ARC/deployments/', { headers });
  expect(limited.status).toBe(429); expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0);
  for (const path of ['/arc/status', '/health', '/auth/status']) expect((await fetch(base + path, { headers })).status).toBe(200);
  expect((await fetch(base + '/ecosystem', { headers: { 'X-Forwarded-For': '198.51.100.78' } })).status).toBe(200);
}, 30_000);

test('cross-site auth mutation is rejected before issuing a challenge', async () => {
  const before = db.query('SELECT COUNT(*) AS n FROM wallet_login_challenges').get();
  expect((await post('/auth/wallet/challenge', { address: wallet.address }, { Origin: 'https://another.example' })).status).toBe(403);
  expect((await post('/auth/wallet/challenge', { address: wallet.address }, { 'Sec-Fetch-Site': 'cross-site' })).status).toBe(403);
  expect(db.query('SELECT COUNT(*) AS n FROM wallet_login_challenges').get()).toEqual(before);
});

test('wallet challenge rate limit rejects before growing the database', async () => {
  const headers = { 'X-Forwarded-For': '198.51.100.20' };
  for (let i = 0; i < 20; i++) expect((await post('/auth/wallet/challenge', { address: wallet.address }, headers)).status).toBe(200);
  const before = db.query('SELECT COUNT(*) AS n FROM wallet_login_challenges').get();
  const limited = await post('/auth/WALLET/challenge/', { address: wallet.address }, headers);
  expect(limited.status).toBe(429); expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0);
  expect(db.query('SELECT COUNT(*) AS n FROM wallet_login_challenges').get()).toEqual(before);
});

test('OAuth starts share a per-IP limit without issuing another state cookie', async () => {
  const headers = { 'X-Forwarded-For': '198.51.100.30' };
  for (let i = 0; i < 30; i++) expect((await fetch(base + '/auth/x/start', { headers })).status).toBe(200);
  const before = db.query('SELECT COUNT(*) AS n FROM x_oauth_states').get();
  const limited = await fetch(base + '/auth/google/start', { headers });
  expect(limited.status).toBe(429); expect(limited.headers.get('set-cookie')).toBeNull();
  expect(db.query('SELECT COUNT(*) AS n FROM x_oauth_states').get()).toEqual(before);
});

test('wallet linking uses chain-neutral exact one-use ownership proof', async () => {
  const challenge = await (await post('/wallet/nonce', {})).json() as { nonce: string; message: string };
  expect(challenge.message).toContain('Ağ değiştirmeniz gerekmez.'); expect(challenge.message).not.toContain('Arc Testnet');
  const signature = await wallet.signMessage({ message: challenge.message });
  const body = { address: wallet.address, signature, ...challenge };
  expect((await post('/wallet/verify', { ...body, message: challenge.message + ' tampered' })).status).toBe(400);
  expect((await post('/wallet/verify', { ...body, chainId: 5042 })).status).toBe(200);
  expect((await post('/wallet/verify', body)).status).toBe(400);
  const next = await (await post('/wallet/nonce', {})).json() as { nonce: string; message: string };
  expect((await post('/wallet/verify', { address: wallet.address, ...next, signature: await wallet.signMessage({ message: next.message }) })).status).toBe(200);
});

test('already-issued legacy nonce accepts only its exact original Testnet message', async () => {
  const nonce = 'ab'.repeat(16), now = new Date().toISOString();
  const message = `Carpan Cüzdan Doğrulama\n\nHesap: hardening_owner\nAğ: Arc Testnet (Chain ID: ${ARC_TESTNET_CHAIN_ID})\n\nCüzdan adresini hesabınıza bağlamak için bu mesajı imzalayın.\n\nNonce: ${nonce}\n\nBu imza gaz ücreti gerektirmez.`;
  db.run("INSERT INTO auth_nonces(id,user_id,nonce,purpose,expires_at,created_at) VALUES('legacy_link','hardening_owner',?,'wallet_verify',?,?)", [nonce, new Date(Date.now() + 60_000).toISOString(), now]);
  const body = { nonce, message, address: wallet.address, signature: await wallet.signMessage({ message }) };
  expect((await post('/wallet/verify', { ...body, chainId: 5042 })).status).toBe(400);
  expect((await post('/wallet/verify', { ...body, chainId: ARC_TESTNET_CHAIN_ID })).status).toBe(200);
});

test('bounded cleanup preserves unexpired records and email anti-abuse history', () => {
  const isolated = new Database(':memory:'), tables = ['auth_nonces', 'wallet_login_challenges', 'email_login_links', 'google_oauth_states', 'x_oauth_states', 'sessions'];
  try {
    for (const table of tables) {
      isolated.exec(`CREATE TABLE ${table}(expires_at TEXT, used INTEGER)`);
      isolated.run(`INSERT INTO ${table} VALUES(?,1),(?,1),(?,1)`, ['2000-01-01T00:00:00.000Z', '2001-01-01T00:00:00.000Z', '2099-01-01T00:00:00.000Z']);
    }
    const first = cleanupAuthRecords(isolated, '2026-10-09T00:00:00.000Z', 1);
    expect(Object.values(first)).toEqual([1, 1, 1, 1, 1, 1]);
    const maintain = createAuthMaintenance(isolated); maintain(Date.parse('2026-10-09T00:00:00.000Z'));
    for (const table of tables) expect(isolated.query(`SELECT * FROM ${table}`).all()).toEqual([{ expires_at: '2099-01-01T00:00:00.000Z', used: 1 }]);
  } finally { isolated.close(); }
});
