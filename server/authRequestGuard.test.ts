import { expect, test } from 'bun:test';
import type { Request, Response } from 'express';
import { AuthRequestLimiter, clientKey, createAuthRequestGuard } from './authRequestGuard';
import { createArcWalletReadGuard, createPublicLiveGuard } from './arcWalletRateLimit';

const hex = (value: number) => value.toString(16);
const call = (guard: ReturnType<typeof createAuthRequestGuard>, method: string, path: string, ip: string) => {
  let status = 200;
  const req = { method, path, ip, get: () => undefined, socket: {} } as unknown as Request;
  const res = { set() { return this; }, status(value: number) { status = value; return this; }, json() { return this; } } as unknown as Response;
  guard(req, res, () => {}); return status;
};
const signIn = [['GET', '/google/start'], ['POST', '/wallet/challenge'], ['POST', '/wallet/complete'], ['POST', '/email/start'], ['POST', '/email/complete']] as const;

test('one IPv6 /48 cannot lock any other visitor out of sign-in', () => {
  const guard = createAuthRequestGuard('https://carpan.test', () => {});
  for (let block = 0; block < 2048; block++) for (let i = 0; i < 10; i++) {
    call(guard, 'POST', '/nonce', `2001:db8:77:${hex(block)}::1`); call(guard, 'POST', '/google-link/preview', `2001:db8:77:${hex(block)}::1`);
  }
  // The attacker aimed at two cheap actions; every action still works for IPv4, a neighbouring /48 and another provider.
  for (const ip of ['203.0.113.9', '::ffff:203.0.113.10', '2001:db8:78::1', '2a00:1450::1'])
    for (const [method, path] of [...signIn, ['POST', '/nonce'], ['POST', '/google-link/preview']] as const) expect(call(guard, method, path, ip)).toBe(200);
  // Only the network that spent its whole share waits, and only for the action it spent.
  expect(call(guard, 'POST', '/nonce', '2001:db8:77:ffff::1')).toBe(429);
  expect(call(guard, 'GET', '/google/start', '2001:db8:77:ffff::1')).toBe(200);
}, 30_000);

test('exhausting one action never blocks another action', () => {
  const guard = createAuthRequestGuard('https://carpan.test', () => {});
  for (let i = 0; i < 4096; i++) for (let n = 0; n < 10; n++) call(guard, 'POST', '/nonce', `${20 + (i >> 8)}.7.1.${i & 255}`);
  expect(call(guard, 'POST', '/nonce', '203.0.113.9')).toBe(429); // Bounded memory: 4,096 separate exhausted IPv4 addresses still fill one action.
  for (const [method, path] of signIn) expect(call(guard, method, path, '203.0.113.9')).toBe(200);
}, 30_000);

test('each network level keeps its own share and memory stays bounded', () => {
  // Every block below is its own /56 (8 keys). A 512-key map gives 32 keys to a /48, 128 to an IPv6 /32 or IPv4 /16, and 256 to all of IPv6.
  const limiter = new AuthRequestLimiter(512), spend = (ip: string) => limiter.consume(`action:${clientKey(ip)}`, 1, 1000, 0).allowed;
  // Free tunnel /48 blocks come from one provider /32.
  for (let site = 0; site < 8; site++) for (let block = 0; block < 40; block++) expect(spend(`2001:470:${hex(site + 1)}:${hex(block * 256)}::1`)).toBe(site < 4 && block < 32);
  expect(limiter.size).toBe(128); expect(spend('2a00:1450::1')).toBe(true);
  // Even all of IPv6 leaves half of the map to IPv4.
  for (let provider = 0; provider < 16; provider++) for (let block = 0; block < 32; block++) spend(`2a01:${hex(provider + 1)}:1:${hex(block * 256)}::1`);
  expect(limiter.size).toBe(256); expect(spend('2a09::1')).toBe(false);
  // One IPv4 /16 gets a quarter, so a rented address range cannot fill the rest either.
  for (let i = 0; i < 600; i++) spend(`198.51.${i >> 8}.${i & 255}`);
  expect(limiter.size).toBe(384); expect(spend('198.51.250.1')).toBe(false); expect(spend('203.0.113.9')).toBe(true);
  for (let i = 0; i < 1000; i++) spend(`${20 + (i >> 6)}.7.1.${i & 63}`);
  expect(limiter.size).toBe(512); expect(spend('192.0.2.1')).toBe(false);
  // Everything is released with the window, including the shares.
  expect(limiter.consume('action:2a09::/64', 1, 1000, 1000).allowed).toBe(true); expect(limiter.size).toBe(1);
  for (let block = 0; block < 32; block++) expect(limiter.consume(`action:${clientKey(`2001:470:1:${hex(block * 256)}::1`)}`, 1, 1000, 1000).allowed).toBe(true);
});

test('a large legitimate IPv6 network is never refused and cannot flush other clients', () => {
  const limiter = new AuthRequestLimiter(), spend = (ip: string) => limiter.consume(`oauth-start:${clientKey(ip)}`, 30, 900_000, 0).allowed;
  for (let i = 0; i < 29; i++) expect(spend('203.0.113.9')).toBe(true);
  // A mobile carrier gives each phone its own /64: 5,000 phones behind one /48, two attempts each.
  for (let phone = 0; phone < 5000; phone++) { expect(spend(`2001:db8:77:${hex(phone)}::1`)).toBe(true); expect(spend(`2001:db8:77:${hex(phone)}::2`)).toBe(true); }
  expect(limiter.size).toBe(257);
  expect(spend('203.0.113.9')).toBe(true); expect(spend('203.0.113.9')).toBe(false); // Its earlier count survived.
});

test('the live and research limits give one IPv6 network the same bounded share', () => {
  for (const [guard, path] of [[createPublicLiveGuard({ limit: 1, clock: () => 0 }), '/ecosystem'], [createArcWalletReadGuard({ limit: 1, clock: () => 0 }), '/arc/verified']] as const) {
    for (let block = 0; block < 5000; block++) call(guard, 'GET', path, `2001:db8:77:${hex(block)}::1`);
    expect(call(guard, 'GET', path, '2001:db8:77:ffff::1')).toBe(429);
    for (const ip of ['203.0.113.9', '2001:db8:78::1']) expect(call(guard, 'GET', path, ip)).toBe(200);
  }
});

test('filling the map cannot reset a key that is close to its limit', () => {
  const limiter = new AuthRequestLimiter(8);
  // The attacker's key is the oldest and one request short of its limit; the others are fresh.
  for (let i = 0; i < 4; i++) expect(limiter.consume('198.51.100.1', 5, 1000, i).allowed).toBe(true);
  for (let i = 0; i < 40; i++) expect(limiter.consume(`10.${i}.0.1`, 5, 1000, 10 + i).allowed).toBe(true);
  expect(limiter.consume('198.51.100.1', 5, 1000, 100).allowed).toBe(true);
  expect(limiter.consume('198.51.100.1', 5, 1000, 101).allowed).toBe(false);
});

test('one subscriber with a whole /56 cannot refuse the neighbouring /56', () => {
  const limiter = new AuthRequestLimiter(4096);
  for (let i = 0; i < 256; i++) for (let n = 0; n < 2; n++) limiter.consume(clientKey(`2001:db8:1:${(0x100 + i).toString(16)}::1`), 2, 1000, 0);
  expect(limiter.consume(clientKey('2001:db8:1:200::1'), 2, 1000, 1).allowed).toBe(true);
  expect(limiter.consume(clientKey('2001:db8:1:1ff::1'), 2, 1000, 1).allowed).toBe(false);
});

test('a HEAD request uses the GET quota because Express runs the same handler', () => {
  const guard = createAuthRequestGuard('https://carpan.app', () => {});
  const send = (method: string) => { let status = 200; const res = { set() { return res; }, status(code: number) { status = code; return res; }, json() { return res; } };
    guard({ method, path: '/google/start', ip: '203.0.113.9', socket: {}, get: () => undefined } as never, res as never, () => {}); return status; };
  for (let i = 0; i < 30; i++) expect(send('HEAD')).toBe(200);
  expect(send('GET')).toBe(429); expect(send('HEAD')).toBe(429);
});
