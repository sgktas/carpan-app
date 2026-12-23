import {alchemyEnabled, alchemyRpcBatch, AlchemyError, type AlchemyEnv, type AlchemyFetch} from './alchemy';

/** Backup source for the Arc live feed: the newest blocks with their transactions straight
 * from the chain, shaped like the explorer rows the Terminal already renders. Used only
 * when the primary explorer section failed. Cost is bounded: one batched request per
 * refresh window, shared by every viewer. */
export type LiveBackup = {blocks: Record<string, unknown>[]; transactions: Record<string, unknown>[]; fetchedAt: string};
const BLOCKS = 5, TX_LIMIT = 50, WINDOW_MS = 10000;
const hex = (value: unknown): bigint | null => typeof value === 'string' && /^0x[0-9a-f]{1,32}$/i.test(value) ? BigInt(value) : null;
const addr = (value: unknown): string | null => typeof value === 'string' && /^0x[0-9a-f]{40}$/i.test(value) ? value.toLowerCase() : null;
const txhash = (value: unknown): string | null => typeof value === 'string' && /^0x[0-9a-f]{64}$/i.test(value) ? value.toLowerCase() : null;
const iso = (seconds: bigint): string => new Date(Number(seconds) * 1000).toISOString();

export function shapeBackup(head: unknown, blocks: unknown[], fetchedAt: string): LiveBackup {
  const latest = hex(head); if (latest === null) throw new AlchemyError('Invalid head block.', 'bad_response');
  const outBlocks: Record<string, unknown>[] = [], outTransactions: Record<string, unknown>[] = [];
  for (const value of blocks) {
    const block = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>, height = hex(block.number), stamp = hex(block.timestamp);
    if (height === null || stamp === null || height > latest || !Array.isArray(block.transactions)) continue;
    const used = hex(block.gasUsed), limit = hex(block.gasLimit), txs = block.transactions as Record<string, unknown>[], timestamp = iso(stamp);
    outBlocks.push({height: Number(height), timestamp, miner: {hash: addr(block.miner)}, transactions_count: txs.length,
      ...(used !== null && limit ? {gas_used_percentage: Number((used * 10000n) / limit) / 100} : {})});
    for (const tx of txs) {
      const hash = txhash(tx?.hash); if (!hash) continue;
      const value = hex(tx.value);
      outTransactions.push({hash, block_number: Number(height), timestamp, from: {hash: addr(tx.from)}, to: tx.to ? {hash: addr(tx.to)} : null,
        value: (value ?? 0n).toString(), method: typeof tx.input === 'string' && tx.input.length >= 10 ? tx.input.slice(0, 10) : null,
        // A block lists its transactions without their result.
        status: null});
    }
  }
  outBlocks.sort((a, b) => (b.height as number) - (a.height as number));
  outTransactions.sort((a, b) => (b.block_number as number) - (a.block_number as number));
  return {blocks: outBlocks, transactions: outTransactions.slice(0, TX_LIMIT), fetchedAt};
}

let cached: {until: number; value: Promise<LiveBackup>} | null = null;
export function resetAlchemyLiveCache(): void {cached = null;}
export function alchemyLiveBackup(env: AlchemyEnv = process.env, fetcher?: AlchemyFetch, clock: () => number = Date.now): Promise<LiveBackup> {
  if (!alchemyEnabled(env)) return Promise.reject(new AlchemyError('Alchemy is not configured.', 'disabled'));
  if (cached && cached.until > clock()) return cached.value;
  const value = (async () => {
    const [head] = await alchemyRpcBatch([{method: 'eth_blockNumber', params: []}], env, fetcher);
    const latest = hex(head); if (latest === null) throw new AlchemyError('Invalid head block.', 'bad_response');
    const wanted = Array.from({length: BLOCKS}, (_, i) => latest - BigInt(i)).filter(n => n >= 0n);
    const blocks = await alchemyRpcBatch(wanted.map(n => ({method: 'eth_getBlockByNumber', params: [`0x${n.toString(16)}`, true]})), env, fetcher);
    return shapeBackup(head, blocks, new Date(clock()).toISOString());
  })();
  cached = {until: clock() + WINDOW_MS, value}; value.catch(() => {if (cached?.value === value) cached = null;});
  return value;
}
