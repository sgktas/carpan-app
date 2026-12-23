import {beforeEach, describe, expect, test} from 'bun:test';
import {alchemyLiveBackup, resetAlchemyLiveCache, shapeBackup} from './alchemyLive';
import type {AlchemyFetch} from './alchemy';

const env = {ALCHEMY_API_KEY: 'test_key_1234567890abcdef'};
const addr = (c: string) => '0x' + c.repeat(40), hash = (n: number) => '0x' + n.toString(16).padStart(64, '0');
const block = (n: number, txs: unknown[] = []) => ({number: '0x' + n.toString(16), timestamp: '0x6730a000', miner: addr('c'), gasUsed: '0x32', gasLimit: '0x64', transactions: txs});
const tx = (n: number) => ({hash: hash(n), from: addr('a'), to: addr('b'), value: '0x5', input: '0xa9059cbb0000'});

beforeEach(() => resetAlchemyLiveCache());

describe('shapeBackup', () => {
  test('maps blocks and transactions, newest first, ignoring malformed entries', () => {
    const out = shapeBackup('0x64', [block(99, [tx(1), {hash: 'bad'}]), block(100, [tx(2)]), {number: 'x'}, block(101)], 'now');
    expect(out.blocks.map(b => b.height)).toEqual([100, 99]);
    expect(out.blocks[1]).toMatchObject({transactions_count: 2, gas_used_percentage: 50});
    expect(out.transactions.map(t => t.hash)).toEqual([hash(2), hash(1)]);
    expect(out.transactions[0]).toMatchObject({value: '5', method: '0xa9059cbb', to: {hash: addr('b')}, status: null});
  });
  test('rejects an invalid head', () => {expect(() => shapeBackup('nope', [], 'now')).toThrow();});
});

describe('alchemyLiveBackup', () => {
  test('uses two batched requests and shares the result inside the window', async () => {
    const bodies: any[] = [];
    const fetcher: AlchemyFetch = async (_u, init) => {
      const body = JSON.parse(init.body); bodies.push(body);
      const reply = Array.isArray(body) ? body.map((c: any) => ({id: c.id, result: block(parseInt(c.params[0], 16), [tx(parseInt(c.params[0], 16))])})) : {id: 1, result: '0x64'};
      return {ok: true, status: 200, text: async () => JSON.stringify(reply)};
    };
    const first = await alchemyLiveBackup(env, fetcher, () => 1000);
    const second = await alchemyLiveBackup(env, fetcher, () => 5000);
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toHaveLength(5);
    expect(first.blocks.map(b => b.height)).toEqual([100, 99, 98, 97, 96]);
    expect(second).toBe(first);
    await alchemyLiveBackup(env, fetcher, () => 12000);
    expect(bodies).toHaveLength(4);
  });
  test('is rejected when Alchemy is off and a failure is not cached', async () => {
    await expect(alchemyLiveBackup({}, undefined, () => 0)).rejects.toMatchObject({code: 'disabled'});
    let calls = 0;
    const broken: AlchemyFetch = async () => {calls++; return {ok: false, status: 503, text: async () => ''};};
    await expect(alchemyLiveBackup(env, broken, () => 0)).rejects.toBeDefined();
    await expect(alchemyLiveBackup(env, broken, () => 1)).rejects.toBeDefined();
    expect(calls).toBe(2);
  });
});
