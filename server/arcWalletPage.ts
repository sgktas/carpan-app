import type {Database} from 'bun:sqlite';
import type {Address} from 'viem';
import {ARC_ASSETS} from '../src/arc-asset-transfers.js';
import {ARC_USDC,type WalletBalances,type WalletVisit} from '../src/arc-wallet.js';
import {arcNode,balanceAbi} from './arcWallet.js';

/** What "My wallet" needs beyond the paid list of movements: balances from the node, and the account's last look. */
const TOKENS=[{symbol:'USDC',address:ARC_USDC,decimals:6},...ARC_ASSETS];
const KEPT_MS=20_000,kept=new Map<string,{until:number;promise:Promise<WalletBalances>}>();

/** USDC, EURC and cirBTC at one block. The node is free, so this spends no explorer credit. */
export function getWalletBalances(address:string):Promise<WalletBalances>{
  address=address.toLowerCase();
  const before=kept.get(address);if(before&&before.until>Date.now())return before.promise;
  const promise=(async()=>{
    if(await arcNode.getChainId()!==5042)throw new Error('Wrong network');
    const block=await arcNode.getBlock();
    const read=await Promise.allSettled(TOKENS.map(token=>arcNode.readContract({address:token.address as Address,abi:balanceAbi,functionName:'balanceOf',args:[address as Address],blockNumber:block.number})));
    if(read.every(one=>one.status==='rejected'))throw new Error('No balance could be read');
    return {address,block:Number(block.number),timestamp:new Date(Number(block.timestamp)*1000).toISOString(),
      balances:TOKENS.map((token,index)=>{const one=read[index];return {token:token.address,symbol:token.symbol,decimals:token.decimals,raw:one.status==='fulfilled'?one.value.toString():null};})};
  })();
  const entry={until:Date.now()+KEPT_MS,promise},drop=()=>{if(kept.get(address)===entry)kept.delete(address);};
  kept.delete(address);kept.set(address,entry);if(kept.size>200)kept.delete(kept.keys().next().value!);
  // An incomplete answer is shown once, never kept: the next look asks again.
  promise.then(result=>{if(result.balances.some(balance=>balance.raw===null))drop();},drop);
  return promise;
}

const SAME_VISIT_MS=30*60_000,MOST_ADDRESSES=50;
export function initWalletVisits(db:Database){
  // seen_*: the latest look. mark_*: the look before this visit, which "new since your last look" is counted from.
  db.run(`CREATE TABLE IF NOT EXISTS arc_wallet_visits (user_id TEXT NOT NULL, address TEXT NOT NULL,
    seen_at INTEGER NOT NULL, seen_block INTEGER NOT NULL, mark_at INTEGER, mark_block INTEGER, PRIMARY KEY(user_id,address))`);
}
/** Writes that the account is looking now, at a list that reaches `block` (null when it is empty), and tells what its
 * previous visit had seen. Looks less than 30 minutes apart are one visit, so a refresh does not lose the mark. */
export function recordWalletVisit(db:Database,userId:string,address:string,block:number|null,now=Date.now()):WalletVisit{
  address=address.toLowerCase();
  type Row={seen_at:number;seen_block:number;mark_at:number|null;mark_block:number|null};
  const before=db.query('SELECT seen_at,seen_block,mark_at,mark_block FROM arc_wallet_visits WHERE user_id=? AND address=?').get(userId,address) as Row|null;
  const same=before!==null&&now-before.seen_at<SAME_VISIT_MS;
  const mark=same?{at:before.mark_at,block:before.mark_block}:{at:before?.seen_at??null,block:before?.seen_block??null};
  // The list can come from a store of a few minutes: an older one does not bring back what was already seen.
  db.run(`INSERT INTO arc_wallet_visits(user_id,address,seen_at,seen_block,mark_at,mark_block) VALUES(?,?,?,?,?,?)
    ON CONFLICT(user_id,address) DO UPDATE SET seen_at=excluded.seen_at,seen_block=excluded.seen_block,mark_at=excluded.mark_at,mark_block=excluded.mark_block`,
  [userId,address,now,Math.max(block??0,before?.seen_block??0),mark.at,mark.block]);
  if(!before)db.run('DELETE FROM arc_wallet_visits WHERE user_id=? AND address NOT IN (SELECT address FROM arc_wallet_visits WHERE user_id=? ORDER BY seen_at DESC,rowid DESC LIMIT ?)',[userId,userId,MOST_ADDRESSES]);
  return {previous:mark.at===null?null:{at:new Date(mark.at).toISOString(),block:mark.block??0}};
}
