import {describe, expect, test} from 'bun:test';
import {ARC_USDC} from '../src/arc-wallet';
import {AlchemyError, alchemyArcUrls, alchemyEnabled, alchemyHealth, alchemyKey, alchemyUsdcTransfers, type AlchemyFetch} from './alchemy';

const KEY = 'test_key_1234567890abcdef', env = {ALCHEMY_API_KEY: KEY};
const wallet = '0x' + 'a'.repeat(40), other = '0x' + 'b'.repeat(40), hash = (n: number) => '0x' + n.toString(16).padStart(64, '0');
const reply = (body: unknown, status = 200): AlchemyFetch => async () => ({ok: status < 400, status, text: async () => JSON.stringify(body)});
const transfer = (over: Record<string, unknown> = {}) => ({hash: hash(1), blockNum: '0x10', from: other, to: wallet, uniqueId: 'u:1', rawContract: {address: ARC_USDC}, ...over});

describe('alchemy config', () => {
  test('is inert without a valid key and respects the kill switch', () => {
    expect(alchemyEnabled({})).toBe(false);
    expect(alchemyEnabled({ALCHEMY_API_KEY: 'short'})).toBe(false);
    expect(alchemyEnabled(env)).toBe(true);
    expect(alchemyEnabled({...env, ALCHEMY_DISABLED: 'true'})).toBe(false);
    expect(alchemyKey({ALCHEMY_API_KEY: 'bad key!'})).toBeNull();
  });
  test('builds Arc urls only from a valid key', () => {
    expect(alchemyArcUrls({})).toBeNull();
    expect(alchemyArcUrls(env)).toEqual({http: `https://arc-mainnet.g.alchemy.com/v2/${KEY}`, ws: `wss://arc-mainnet.g.alchemy.com/v2/${KEY}`});
  });
});

describe('alchemy health', () => {
  test('accepts chain 5042 only', async () => {
    expect(await alchemyHealth(env, reply({result: '0x13b2'}))).toEqual({ok: true, chainId: 5042});
    expect(await alchemyHealth(env, reply({result: '0x1'}))).toEqual({ok: false, chainId: 1});
  });
  test('fails closed when disabled', async () => {
    await expect(alchemyHealth({}, reply({}))).rejects.toMatchObject({code: 'disabled'});
  });
});

describe('alchemy transfers', () => {
  test('keeps only valid USDC movements touching the wallet', async () => {
    const seen: {url: string; body: Record<string, any>}[] = [];
    const fetcher: AlchemyFetch = async (url, init) => {seen.push({url, body: JSON.parse(init.body)}); return {ok: true, status: 200, text: async () => JSON.stringify({result: {pageKey: 'next.1', transfers: [
      transfer(), transfer({hash: hash(2), rawContract: {address: '0x' + 'c'.repeat(40)}}), transfer({hash: hash(3), from: other, to: other}),
      transfer({hash: 'nope'}), transfer({hash: hash(4), from: wallet, to: wallet}), transfer({hash: hash(5), blockNum: 'zz'}),
    ]}})};};
    const page = await alchemyUsdcTransfers(wallet, 'in', {limit: 500}, env, fetcher, () => 0);
    expect(page.hints.map(h => h.hash)).toEqual([hash(1)]);
    expect(page.hints[0].block).toBe('16');
    expect(page.pageKey).toBe('next.1');
    expect(page.fetchedAt).toBe(new Date(0).toISOString());
    expect(seen[0].body.method).toBe('alchemy_getAssetTransfers');
    expect(seen[0].body.params[0]).toMatchObject({toAddress: wallet, contractAddresses: [ARC_USDC], category: ['erc20'], maxCount: '0x64'});
    expect(seen[0].body.params[0].fromAddress).toBeUndefined();
  });
  test('outgoing queries use fromAddress', async () => {
    let params: any; await alchemyUsdcTransfers(wallet, 'out', {}, env, async (_u, init) => {params = JSON.parse(init.body).params[0]; return {ok: true, status: 200, text: async () => '{"result":{"transfers":[]}}'};});
    expect(params.fromAddress).toBe(wallet); expect(params.toAddress).toBeUndefined();
  });
  test('rejects bad input before any request', async () => {
    await expect(alchemyUsdcTransfers('0x123', 'in', {}, env, reply({}))).rejects.toMatchObject({code: 'invalid'});
    await expect(alchemyUsdcTransfers(wallet, 'in', {pageKey: 'bad key'}, env, reply({}))).rejects.toMatchObject({code: 'invalid'});
  });
  test('maps failures to typed errors without leaking the key', async () => {
    await expect(alchemyUsdcTransfers(wallet, 'in', {}, env, reply({}, 429))).rejects.toMatchObject({code: 'rate_limited'});
    await expect(alchemyUsdcTransfers(wallet, 'in', {}, env, reply({error: {message: `bad ${KEY}`}}))).rejects.toThrow(/\[redacted\]/);
    const boom: AlchemyFetch = async () => {throw new Error(`connect failed https://x/v2/${KEY}`);};
    const error = await alchemyUsdcTransfers(wallet, 'in', {}, env, boom).catch(e => e) as AlchemyError;
    expect(error).toBeInstanceOf(AlchemyError); expect(error.message).not.toContain(KEY);
    await expect(alchemyUsdcTransfers(wallet, 'in', {}, env, reply({result: {transfers: 'x'}}))).rejects.toMatchObject({code: 'bad_response'});
  });
});
