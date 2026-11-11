import {ARC_USDC} from '../src/arc-wallet';

/** Server-side Alchemy access for Arc mainnet. The key lives only in the server
 * environment, is never returned to a browser and never appears in an error. The
 * module is inert unless ALCHEMY_API_KEY is set. Results are discovery hints only:
 * callers must still verify every receipt against the chain before using it. */
export type AlchemyEnv = Record<string, string | undefined>;
export type AlchemyFetch = (url: string, init: {method: 'POST'; headers: Record<string, string>; body: string; signal: AbortSignal}) => Promise<{ok: boolean; status: number; text(): Promise<string>}>;
export type AlchemyTransferHint = {hash: string; block: string; from: string; to: string; uniqueId: string};
export type AlchemyTransferPage = {hints: AlchemyTransferHint[]; pageKey: string | null; fetchedAt: string};

const KEY_PATTERN = /^[A-Za-z0-9_-]{16,128}$/, ADDRESS = /^0x[0-9a-f]{40}$/i, HASH = /^0x[0-9a-f]{64}$/i;
const TIMEOUT_MS = 8000, MAX_BODY = 2_000_000, MAX_COUNT = 100;

export class AlchemyError extends Error {constructor(message: string, readonly code: 'disabled' | 'invalid' | 'http' | 'rate_limited' | 'timeout' | 'bad_response') {super(message); this.name = 'AlchemyError';}}

export function alchemyKey(env: AlchemyEnv = process.env): string | null {
  const key = env.ALCHEMY_API_KEY?.trim();
  return key && KEY_PATTERN.test(key) ? key : null;
}
export const alchemyEnabled = (env: AlchemyEnv = process.env): boolean => alchemyKey(env) !== null && env.ALCHEMY_DISABLED !== 'true';
/** Server-only endpoints. Put these in ARC_MAINNET_RPC_URL / ARC_MAINNET_WS_URL; never in a VITE_ variable. */
export function alchemyArcUrls(env: AlchemyEnv = process.env): {http: string; ws: string} | null {
  const key = alchemyKey(env); if (!key) return null;
  return {http: `https://arc-mainnet.g.alchemy.com/v2/${key}`, ws: `wss://arc-mainnet.g.alchemy.com/v2/${key}`};
}
const redact = (text: string, key: string): string => text.split(key).join('[redacted]');

export type AlchemyCall = {method: string; params: unknown[]};
/** One batched JSON-RPC request; results come back in call order. Any per-call error fails the batch. */
export async function alchemyRpcBatch(calls: AlchemyCall[], env: AlchemyEnv = process.env, fetcher: AlchemyFetch = fetch as unknown as AlchemyFetch): Promise<unknown[]> {
  const urls = alchemyArcUrls(env), key = alchemyKey(env);
  if (!urls || !key || env.ALCHEMY_DISABLED === 'true') throw new AlchemyError('Alchemy is not configured.', 'disabled');
  if (!calls.length || calls.length > 20) throw new AlchemyError('Invalid batch size.', 'invalid');
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const payload = calls.map((call, index) => ({id: index + 1, jsonrpc: '2.0', method: call.method, params: call.params}));
    const response = await fetcher(urls.http, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(calls.length === 1 ? payload[0] : payload), signal: controller.signal});
    if (response.status === 429) throw new AlchemyError('Alchemy rate limit reached.', 'rate_limited');
    if (!response.ok) throw new AlchemyError(`Alchemy request failed (${response.status}).`, 'http');
    const text = await response.text();
    if (text.length > MAX_BODY) throw new AlchemyError('Alchemy response too large.', 'bad_response');
    let body: unknown;
    try {body = JSON.parse(text);} catch {throw new AlchemyError('Alchemy returned invalid JSON.', 'bad_response');}
    const entries = (Array.isArray(body) ? body : [body]) as {id?: number; result?: unknown; error?: {message?: string}}[];
    if (entries.length !== calls.length) throw new AlchemyError('Unexpected batch response.', 'bad_response');
    const results: unknown[] = new Array(calls.length);
    for (const entry of entries) {
      if (entry?.error) throw new AlchemyError(redact(String(entry.error.message || 'Alchemy error').slice(0, 200), key), 'http');
      const index = calls.length === 1 ? 0 : Number(entry?.id) - 1;
      if (!Number.isInteger(index) || index < 0 || index >= calls.length) throw new AlchemyError('Unexpected batch response.', 'bad_response');
      results[index] = entry.result;
    }
    return results;
  } catch (error) {
    if (error instanceof AlchemyError) throw error;
    if (controller.signal.aborted) throw new AlchemyError('Alchemy request timed out.', 'timeout');
    throw new AlchemyError(redact(error instanceof Error ? error.message : 'Alchemy request failed.', key), 'http');
  } finally {clearTimeout(timer);}
}
const rpc = async (method: string, params: unknown[], env: AlchemyEnv, fetcher: AlchemyFetch): Promise<unknown> => (await alchemyRpcBatch([{method, params}], env, fetcher))[0];

/** Cheap connectivity probe (eth_chainId must be 5042). */
export async function alchemyHealth(env: AlchemyEnv = process.env, fetcher: AlchemyFetch = fetch as unknown as AlchemyFetch): Promise<{ok: boolean; chainId: number | null}> {
  const result = await rpc('eth_chainId', [], env, fetcher);
  const chainId = typeof result === 'string' && /^0x[0-9a-f]+$/i.test(result) ? Number.parseInt(result, 16) : null;
  return {ok: chainId === 5042, chainId};
}

/** One page of USDC transfers touching `wallet` (Transfers API). Direction is queried
 * separately so a single call never mixes incoming and outgoing pages. */
export async function alchemyUsdcTransfers(wallet: string, direction: 'in' | 'out', options: {pageKey?: string | null; limit?: number} = {},
  env: AlchemyEnv = process.env, fetcher: AlchemyFetch = fetch as unknown as AlchemyFetch, clock: () => number = Date.now): Promise<AlchemyTransferPage> {
  if (!ADDRESS.test(wallet)) throw new AlchemyError('Invalid wallet address.', 'invalid');
  const limit = Math.min(Math.max(Math.trunc(options.limit ?? 50), 1), MAX_COUNT);
  if (options.pageKey != null && !/^[A-Za-z0-9._:-]{1,512}$/.test(options.pageKey)) throw new AlchemyError('Invalid page key.', 'invalid');
  const filter: Record<string, unknown> = {fromBlock: '0x0', toBlock: 'latest', category: ['erc20'], contractAddresses: [ARC_USDC], order: 'desc', maxCount: `0x${limit.toString(16)}`, excludeZeroValue: true, withMetadata: false};
  filter[direction === 'in' ? 'toAddress' : 'fromAddress'] = wallet.toLowerCase();
  if (options.pageKey) filter.pageKey = options.pageKey;
  const result = await rpc('alchemy_getAssetTransfers', [filter], env, fetcher) as {transfers?: unknown; pageKey?: unknown} | null;
  if (!result || !Array.isArray(result.transfers) || result.transfers.length > MAX_COUNT) throw new AlchemyError('Unexpected transfers response.', 'bad_response');
  const hints: AlchemyTransferHint[] = [], me = wallet.toLowerCase();
  for (const value of result.transfers) {
    const item = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>, raw = (item.rawContract && typeof item.rawContract === 'object' ? item.rawContract : {}) as Record<string, unknown>;
    const from = typeof item.from === 'string' ? item.from.toLowerCase() : '', to = typeof item.to === 'string' ? item.to.toLowerCase() : '';
    // Drop anything that is not a USDC movement with the wallet on exactly one side.
    if (typeof item.hash !== 'string' || !HASH.test(item.hash) || typeof item.blockNum !== 'string' || !/^0x[0-9a-f]{1,16}$/i.test(item.blockNum)
      || !ADDRESS.test(from) || !ADDRESS.test(to) || from === to || (from !== me && to !== me)
      || typeof raw.address !== 'string' || raw.address.toLowerCase() !== ARC_USDC.toLowerCase()) continue;
    hints.push({hash: item.hash.toLowerCase(), block: BigInt(item.blockNum).toString(), from, to, uniqueId: typeof item.uniqueId === 'string' ? item.uniqueId.slice(0, 100) : ''});
  }
  const pageKey = typeof result.pageKey === 'string' && /^[A-Za-z0-9._:-]{1,512}$/.test(result.pageKey) ? result.pageKey : null;
  return {hints, pageKey, fetchedAt: new Date(clock()).toISOString()};
}
