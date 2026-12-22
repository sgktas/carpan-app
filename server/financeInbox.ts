import type {Database} from 'bun:sqlite';
import type {TransactionReceipt} from 'viem';
import type {CollectionProof,CollectionRequest} from '../src/collections';
import {FINANCE_INBOX_RETENTION,type FinanceInbox,type FinanceInboxCoverage,type FinanceInboxRange,type FinanceInboxSuggestion} from '../src/finance-inbox';
import {ARC_SYSTEM_EMITTER,collectionReceipt,collectionRpcClient,collectionTransferEvent} from './collectionReceipts';
import {listCollections} from './collections';

export const INBOX_BLOCK_WINDOW=1024,INBOX_TRANSACTION_LIMIT=20,INBOX_EVENT_LIMIT=100,INBOX_REFRESH_MS=30000,INBOX_RANGE_LIMIT=200;
type InboxLog={address:string;transactionHash:string|null;blockNumber:bigint|null;logIndex:number|null;removed?:boolean;args?:{from?:string;to?:string;value?:bigint}};
type InboxBlock={number:bigint;hash:string|null;timestamp:bigint};
export type InboxReader={chainId:()=>Promise<number>;latest:()=>Promise<InboxBlock>;logs:(wallet:string,from:bigint,to:bigint)=>Promise<InboxLog[]>;receipt:(hash:string)=>Promise<TransactionReceipt>;block:(number:bigint)=>Promise<InboxBlock>};
export const inboxRpcReader:InboxReader={
  chainId:()=>collectionRpcClient.getChainId(),
  latest:async()=>{const b=await collectionRpcClient.getBlock();return {number:b.number,hash:b.hash,timestamp:b.timestamp};},
  logs:(wallet,fromBlock,toBlock)=>collectionRpcClient.getLogs({address:ARC_SYSTEM_EMITTER,event:collectionTransferEvent,args:{to:wallet as `0x${string}`},fromBlock,toBlock,strict:true}),
  receipt:hash=>collectionRpcClient.getTransactionReceipt({hash:hash as `0x${string}`}),
  block:async number=>{const b=await collectionRpcClient.getBlock({blockNumber:number});return {number:b.number,hash:b.hash,timestamp:b.timestamp};},
};
export function initFinanceInbox(db:Database){
  db.run(`CREATE TABLE IF NOT EXISTS arc_finance_inbox(user_id TEXT NOT NULL,wallet TEXT NOT NULL,data TEXT NOT NULL,refreshed_at TEXT NOT NULL,PRIMARY KEY(user_id,wallet))`);
}
export function inboxWallets(db:Database,userId:string):string[]{
  const owner=db.query('SELECT wallet_address,wallet_verified_at FROM users WHERE id=?').get(userId) as {wallet_address:string|null;wallet_verified_at:string|null}|null;
  const requests=db.query('SELECT DISTINCT recipient FROM arc_collection_requests WHERE user_id=? AND cancelled=0 ORDER BY created_at DESC').all(userId) as {recipient:string}[];
  return [...new Set([...(owner?.wallet_verified_at&&owner.wallet_address?[owner.wallet_address.toLowerCase()]:[]),...requests.map(r=>r.recipient.toLowerCase())])].filter(a=>/^0x[0-9a-f]{40}$/.test(a));
}
function selectWallet(db:Database,userId:string,value:unknown){
  const wallets=inboxWallets(db,userId),selected=typeof value==='string'?value.toLowerCase():wallets[0]||null;
  if(selected&&!wallets.includes(selected))throw new Error('Bu cüzdan hesabının tahsilat taleplerine bağlı değil.');
  return {wallets,selected};
}
type OpenRequest={request:CollectionRequest;remaining:string;created:number;due:number|null};
/** Requests that still expect money, grouped by recipient in reference order, so each payment only compares. */
function openRequests(requests:CollectionRequest[]):Map<string,OpenRequest[]>{
  const groups=new Map<string,OpenRequest[]>();
  for(const request of requests){
    if(request.cancelled)continue;const remaining=BigInt(request.expectedRaw6)*1000000000000n-BigInt(request.receivedRaw18);if(remaining<=0n)continue;
    const open={request,remaining:remaining.toString(),created:Date.parse(request.createdAt),due:request.due?Date.parse(`${request.due}T23:59:59.999Z`):null},group=groups.get(request.recipient);if(group)group.push(open);else groups.set(request.recipient,[open]);
  }
  for(const group of groups.values())group.sort((a,b)=>a.request.reference.localeCompare(b.request.reference));
  return groups;
}
function suggest(proof:CollectionProof,groups:Map<string,OpenRequest[]>):FinanceInboxSuggestion[]{
  // Evidence suggests a request; it never confirms the invoice or changes its received amount.
  const at=Date.parse(proof.timestamp),raw=BigInt(proof.raw18).toString(),both:OpenRequest[]=[],amount:OpenRequest[]=[],payer:OpenRequest[]=[];
  for(const open of groups.get(proof.to)||[]){
    const amountMatches=open.remaining===raw,payerMatches=!!open.request.payer&&open.request.payer===proof.from;
    if((amountMatches||payerMatches)&&at>=open.created&&(open.due===null||at<=open.due))(amountMatches?payerMatches?both:amount:payer).push(open);
  }
  return [...both,...amount,...payer].slice(0,3).map(open=>{const r=open.request;return {requestId:r.id,reference:r.reference,customer:r.customer,invoice:r.invoice,remainingRaw18:open.remaining,amountMatches:open.remaining===raw,payerMatches:!!r.payer&&r.payer===proof.from,afterRequest:true,beforeDue:true};});
}
export const inboxSuggestions=(proof:CollectionProof,requests:CollectionRequest[]):FinanceInboxSuggestion[]=>suggest(proof,openRequests(requests));
export type InboxScan={proofs:CollectionProof[];coverage:FinanceInboxCoverage;ranges:FinanceInboxRange[]};
/** `span` reaches from the first to the last block any scan asked for; whatever `ranges` leaves out of it is unread. */
type Snapshot=InboxScan&{observedAt:Record<string,string>;span:FinanceInboxRange|null};
const proofKey=(proof:CollectionProof)=>`${proof.hash}:${proof.logIndex}`;
function joinRanges(ranges:FinanceInboxRange[]):FinanceInboxRange[]{
  const joined:{from:bigint;to:bigint}[]=[];
  for(const range of ranges.map(r=>({from:BigInt(r.from),to:BigInt(r.to)})).sort((a,b)=>a.from<b.from?-1:a.from>b.from?1:0)){
    const last=joined.at(-1);if(last&&range.from<=last.to+1n){if(range.to>last.to)last.to=range.to;}else joined.push(range);
  }
  // Over the cap the shortest read ranges are forgotten: the gaps around them merge and widen, none disappears.
  const size=(r:{from:bigint;to:bigint})=>r.to-r.from,kept=joined.length<=INBOX_RANGE_LIMIT?joined:[...joined].sort((a,b)=>size(a)>size(b)?-1:size(a)<size(b)?1:a.from>b.from?-1:1).slice(0,INBOX_RANGE_LIMIT).sort((a,b)=>a.from<b.from?-1:1);
  return kept.map(r=>({from:r.from.toString(),to:r.to.toString()}));
}
const extent=(ranges:FinanceInboxRange[]):FinanceInboxRange|null=>ranges.length?ranges.reduce((a,b)=>({from:BigInt(b.from)<BigInt(a.from)?b.from:a.from,to:BigInt(b.to)>BigInt(a.to)?b.to:a.to})):null;
/** Blocks whose payments were never read, inside or between scans. History before the first scan is never claimed. */
function inboxGaps({span,ranges}:Pick<Snapshot,'span'|'ranges'>):FinanceInboxRange[]{
  if(!span)return [];const gaps:FinanceInboxRange[]=[];let next=BigInt(span.from);
  for(const range of ranges){if(BigInt(range.from)>next)gaps.push({from:next.toString(),to:(BigInt(range.from)-1n).toString()});next=BigInt(range.to)+1n;}
  if(next<=BigInt(span.to))gaps.push({from:next.toString(),to:span.to});return gaps;
}
function parseSnapshot(data:string):Snapshot{
  const stored=JSON.parse(data) as {proofs:CollectionProof[];coverage:FinanceInboxCoverage;observedAt?:Record<string,string>;ranges?:FinanceInboxRange[];span?:FinanceInboxRange|null},c=stored.coverage;
  // Older rows kept only the last scan. An incomplete one did not say which blocks it missed, so only its last block is claimed.
  const ranges=stored.ranges||[{from:c.truncated||c.failedTransactions?c.toBlock:c.fromBlock,to:c.toBlock}];
  return {proofs:stored.proofs,coverage:c,ranges,span:stored.span||extent(ranges),
    observedAt:Object.fromEntries(stored.proofs.map(p=>[proofKey(p),stored.observedAt?.[proofKey(p)]||c.fetchedAt]))};
}
/** Adds one verified scan to the kept evidence. Every proof is a receipt-verified chain read; none is edited here. */
export function mergeInboxScan(current:Snapshot|null,scan:InboxScan):Snapshot{
  // Another process may store a newer scan first; the later chain read always wins.
  const at=scan.coverage.fetchedAt,latest=!current||at>=current.coverage.fetchedAt;
  const kept=new Map((current?.proofs||[]).map(p=>[proofKey(p),{proof:p,seen:current!.observedAt[proofKey(p)]}]));
  for(const proof of scan.proofs){
    const old=kept.get(proofKey(proof)),same=!!old&&old.proof.from===proof.from&&old.proof.to===proof.to&&old.proof.raw18===proof.raw18&&old.proof.block===proof.block;
    if(old&&!latest){if(same&&at<old.seen)old.seen=at;continue;}
    kept.set(proofKey(proof),{proof,seen:same&&old!.seen<at?old!.seen:at});
  }
  const items=[...kept.values()].sort((a,b)=>{const x=BigInt(a.proof.block),y=BigInt(b.proof.block);return x>y?-1:x<y?1:b.proof.logIndex-a.proof.logIndex;}).slice(0,FINANCE_INBOX_RETENTION);
  return {proofs:items.map(i=>i.proof),coverage:latest?scan.coverage:current!.coverage,ranges:joinRanges([...(current?.ranges||[]),...scan.ranges]),span:extent([...(current?.span?[current.span]:[]),{from:scan.coverage.fromBlock,to:scan.coverage.toBlock}]),observedAt:Object.fromEntries(items.map(i=>[proofKey(i.proof),i.seen]))};
}
/** Read, merge and write under one write lock, so overlapping refreshes cannot drop each other's payments. */
export function storeInboxScan(db:Database,userId:string,wallet:string,scan:InboxScan){
  db.transaction(()=>{
    const row=db.query('SELECT data FROM arc_finance_inbox WHERE user_id=? AND wallet=?').get(userId,wallet) as {data:string}|null;
    const snapshot=mergeInboxScan(row?parseSnapshot(row.data):null,scan);
    db.run('INSERT INTO arc_finance_inbox(user_id,wallet,data,refreshed_at) VALUES(?,?,?,?) ON CONFLICT(user_id,wallet) DO UPDATE SET data=excluded.data,refreshed_at=excluded.refreshed_at',[userId,wallet,JSON.stringify(snapshot),snapshot.coverage.fetchedAt]);
  }).immediate();
}
export function readFinanceInbox(db:Database,userId:string,wallet?:unknown):FinanceInbox{
  const {wallets,selected}=selectWallet(db,userId,wallet);
  const row=selected?db.query('SELECT data,refreshed_at FROM arc_finance_inbox WHERE user_id=? AND wallet=?').get(userId,selected) as {data:string;refreshed_at:string}|null:null;
  const snapshot=row?parseSnapshot(row.data):null,open=openRequests(snapshot?.proofs.length?listCollections(db,userId):[]);
  const linked=new Map((db.query('SELECT hash,log_index,request_id FROM arc_collection_proofs WHERE user_id=?').all(userId) as {hash:string;log_index:number;request_id:string}[]).map(r=>[`${r.hash}:${r.log_index}`,r.request_id]));
  return {wallets,selectedWallet:selected,items:(snapshot?.proofs||[]).map(proof=>{const linkedRequestId=linked.get(proofKey(proof))||null;return {proof,observedAt:snapshot!.observedAt[proofKey(proof)],linkedRequestId,suggestions:linkedRequestId?[]:suggest(proof,open)};}),coverage:snapshot?.coverage||null,gaps:snapshot?inboxGaps(snapshot):[],refreshAfter:row?new Date(Date.parse(row.refreshed_at)+INBOX_REFRESH_MS).toISOString():null,source:'arc_system_events',scope:'bounded_incoming_usdc',includesGas:true};
}
export async function scanFinanceInbox(wallet:string,reader:InboxReader,now=Date.now()):Promise<InboxScan>{
  if(await reader.chainId()!==5042)throw new Error('RPC Arc Mainnet ağına bağlı değil.');
  const latest=await reader.latest(),from=latest.number>=BigInt(INBOX_BLOCK_WINDOW-1)?latest.number-BigInt(INBOX_BLOCK_WINDOW-1):0n;
  const logs=await reader.logs(wallet,from,latest.number);
  const relevant=logs.filter(l=>l.address.toLowerCase()===ARC_SYSTEM_EMITTER&&!l.removed&&l.transactionHash&&/^0x[0-9a-f]{64}$/i.test(l.transactionHash)&&l.blockNumber!==null&&l.blockNumber>=from&&l.blockNumber<=latest.number&&Number.isSafeInteger(l.logIndex)&&l.logIndex!>=0&&l.args?.to?.toLowerCase()===wallet&&l.args.from&&/^0x[0-9a-f]{40}$/i.test(l.args.from)&&l.args.from.toLowerCase()!=='0x'+'0'.repeat(40)&&l.args.from.toLowerCase()!==wallet&&typeof l.args.value==='bigint'&&l.args.value>0n).sort((a,b)=>a.blockNumber!>b.blockNumber!?-1:a.blockNumber!<b.blockNumber!?1:b.logIndex!-a.logIndex!);
  const hashes=[...new Set(relevant.map(l=>l.transactionHash!.toLowerCase()))],selected=hashes.slice(0,INBOX_TRANSACTION_LIMIT),proofs=new Map<string,CollectionProof>(),verified=new Set<string>();
  let failed=0,checked=0,consecutiveFailures=0,truncated=hashes.length>selected.length;
  // Sequential receipt reads cap provider pressure; no polling, chain-wide scan or Blockscout credits.
  const blocks=new Map<string,InboxBlock>();
  for(const hash of selected){checked++;try{
    const receipt=await reader.receipt(hash);
    if(receipt.transactionHash.toLowerCase()!==hash||receipt.blockNumber<from||receipt.blockNumber>latest.number)throw new Error('Receipt scope mismatch');
    let block=blocks.get(receipt.blockNumber.toString());if(!block){block=await reader.block(receipt.blockNumber);blocks.set(receipt.blockNumber.toString(),block);}
    if(block.number!==receipt.blockNumber||block.hash?.toLowerCase()!==receipt.blockHash.toLowerCase())throw new Error('Receipt block mismatch');
    let complete=true;
    for(const proof of collectionReceipt(receipt,block.timestamp,wallet,'')){const key=proofKey(proof);if(proofs.size>=INBOX_EVENT_LIMIT&&!proofs.has(key)){truncated=true;complete=false;continue;}proofs.set(key,proof);}
    if(complete)verified.add(hash);consecutiveFailures=0;
  }catch{failed++;if(++consecutiveFailures>=3){truncated=true;break;}}}
  if(selected.length&&failed===checked)throw new Error('Gelen hareketlerin zincir kanıtı alınamadı. Mevcut kayıt korunuyor; yeniden dene.');
  // A block holding a payment that was skipped or failed stays unclaimed, so a later scan or the gap note accounts for it.
  const ranges:FinanceInboxRange[]=[];let start=from;
  for(const missed of [...new Set(relevant.filter(l=>!verified.has(l.transactionHash!.toLowerCase())).map(l=>l.blockNumber!))].sort((a,b)=>a<b?-1:a>b?1:0)){if(missed>start)ranges.push({from:start.toString(),to:(missed-1n).toString()});start=missed+1n;}
  if(start<=latest.number)ranges.push({from:start.toString(),to:latest.number.toString()});
  return {proofs:[...proofs.values()],ranges,coverage:{wallet,fromBlock:from.toString(),toBlock:latest.number.toString(),fetchedAt:new Date(now).toISOString(),checkedTransactions:checked,candidateTransactions:hashes.length,failedTransactions:failed,truncated,blockWindow:INBOX_BLOCK_WINDOW,transactionLimit:INBOX_TRANSACTION_LIMIT}};
}
const scans=new Map<string,{until:number;promise:Promise<InboxScan>}>();
const active=new Map<string,Promise<FinanceInbox>>();
export async function refreshFinanceInbox(db:Database,userId:string,wallet?:unknown,reader:InboxReader=inboxRpcReader,now=Date.now()):Promise<FinanceInbox>{
  const {selected}=selectWallet(db,userId,wallet);if(!selected)return readFinanceInbox(db,userId);
  const key=`${userId}/${selected}`,ongoing=active.get(key);if(ongoing)return ongoing;
  const existing=db.query('SELECT refreshed_at FROM arc_finance_inbox WHERE user_id=? ORDER BY refreshed_at DESC LIMIT 1').get(userId) as {refreshed_at:string}|null;
  if(existing&&now-Date.parse(existing.refreshed_at)<INBOX_REFRESH_MS)return readFinanceInbox(db,userId,selected);
  const job=(async()=>{
    let cached=scans.get(selected);
    if(!cached||cached.until<=now){const promise=scanFinanceInbox(selected,reader,now);cached={until:now+INBOX_REFRESH_MS,promise};scans.set(selected,cached);promise.catch(()=>scans.delete(selected));if(scans.size>200)scans.delete(scans.keys().next().value!);}
    const scan=await cached.promise;
    // Store only verified events. A failed top-level read never replaces or extends the kept evidence.
    storeInboxScan(db,userId,selected,scan);
    return readFinanceInbox(db,userId,selected);
  })();active.set(key,job);try{return await job;}finally{active.delete(key);}
}
/** Kept proofs are lookup hints only: assignment re-reads the receipt and refuses a changed amount, sender or block. */
export function inboxProof(db:Database,userId:string,wallet:string,hash:string,logIndex:number):CollectionProof{
  const {selected}=selectWallet(db,userId,wallet),row=db.query('SELECT data FROM arc_finance_inbox WHERE user_id=? AND wallet=?').get(userId,selected) as {data:string}|null;
  const proof=row&&parseSnapshot(row.data).proofs.find(p=>p.hash===hash&&p.logIndex===logIndex);
  if(!proof)throw new Error('Gelen kutusunda doğrulanmış hareket bulunamadı. Yenile veya işlem hash’ini kullan.');
  return proof;
}
