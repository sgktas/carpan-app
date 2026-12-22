import {describe,it,expect} from 'bun:test';
import {Database} from 'bun:sqlite';
import {encodeAbiParameters,encodeEventTopics,type TransactionReceipt} from 'viem';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ARC_SYSTEM_EMITTER,collectionTransferEvent} from './collectionReceipts';
import {INBOX_BLOCK_WINDOW,INBOX_RANGE_LIMIT,INBOX_TRANSACTION_LIMIT,initFinanceInbox,readFinanceInbox,refreshFinanceInbox,scanFinanceInbox,inboxSuggestions,inboxProof,mergeInboxScan,storeInboxScan,type InboxReader,type InboxScan} from './financeInbox';
import {initCollections,createCollection,getCollection,listCollections,attachCollectionProofs,decideCollectionProof,collectionAudit} from './collections';
import type {CollectionProof,CollectionRequest} from '../src/collections';
import {FINANCE_INBOX_RETENTION,type FinanceInboxRange} from '../src/finance-inbox';

const payer='0x'+'2'.repeat(40),zero='0x'+'0'.repeat(40),blockHash='0x'+'e'.repeat(64),usdc='0x3600000000000000000000000000000000000000';
const hash=(i:number)=>'0x'+i.toString(16).padStart(64,'0');
function wallet(){return '0x'+randomBytes(20).toString('hex');}
function log(recipient:string,transactionHash:string,index:number,value:bigint,emitter=ARC_SYSTEM_EMITTER,from=payer){return {address:emitter,transactionHash,logIndex:index,blockNumber:5000n,blockHash,removed:false,args:{from,to:recipient,value},data:encodeAbiParameters([{type:'uint256'}],[value]),topics:encodeEventTopics({abi:[collectionTransferEvent],eventName:'Transfer',args:{from:from as `0x${string}`,to:recipient as `0x${string}`}})};}
function receipt(recipient:string,transactionHash=hash(1),raw=1000000000000000000n,extra:unknown[]=[]):TransactionReceipt{return {status:'success',transactionHash,from:payer,blockNumber:5000n,blockHash,gasUsed:21000n,effectiveGasPrice:20000000000n,logs:[log(recipient,transactionHash,0,raw),...extra]} as unknown as TransactionReceipt;}
function reader(recipient:string):InboxReader{return {chainId:async()=>5042,latest:async()=>({number:5000n,hash:blockHash,timestamp:1780000000n}),logs:async()=>[log(recipient,hash(1),0,1000000000000000000n)],receipt:async h=>receipt(recipient,h),block:async n=>({number:n,hash:blockHash,timestamp:1780000000n})};}
function database(recipient:string){const db=new Database(':memory:');db.run('CREATE TABLE users(id TEXT PRIMARY KEY,wallet_address TEXT,wallet_verified_at TEXT)');db.run('INSERT INTO users VALUES(?,?,?),(?,?,?)',['a',recipient,'2026-01-01','b',wallet(),'2026-01-01']);initCollections(db);initFinanceInbox(db);return db;}
const draft={customer:'Client',invoice:'INV',amount:'1',payer,due:''};
describe('Bounded canonical Arc collection inbox',()=>{
  it('reads native and mirrored ERC20 once with exact precision, retaining gas separately',async()=>{
    const address=wallet(),r=reader(address);let range:bigint[]=[];
    r.logs=async(_wallet,from,to)=>{range=[from,to];return [log(address,hash(1),0,1000000000000000000n),log(address,hash(1),1,1000000n,usdc),log(address,hash(2),0,1n)];};
    r.receipt=async h=>h===hash(1)?receipt(address,h,1000000000000000000n,[log(address,h,1,1000000n,usdc)]):receipt(address,h,1n);
    const data=await scanFinanceInbox(address,r);
    expect(range).toEqual([5000n-BigInt(INBOX_BLOCK_WINDOW-1),5000n]);expect(data.proofs).toHaveLength(2);
    expect(data.proofs.find(p=>p.hash===hash(1))?.interface).toBe('erc20');expect(data.proofs.find(p=>p.hash===hash(2))?.raw18).toBe('1');
    expect(data.proofs.find(p=>p.hash===hash(2))?.interface).toBe('native');expect(data.proofs[0].gasRaw18).toBe('420000000000000');expect(data.proofs[0].decision).toBe('review');
  });
  it('rejects wrong network before reads and excludes mint, self, removed and foreign events',async()=>{
    const address=wallet(),r=reader(address);let queries=0;r.chainId=async()=>5042002;r.logs=async()=>{queries++;return [];};
    expect(scanFinanceInbox(address,r)).rejects.toThrow('Mainnet');expect(queries).toBe(0);
    r.chainId=async()=>5042;r.logs=async()=>[log(address,hash(1),0,1n,ARC_SYSTEM_EMITTER,zero),log(address,hash(2),0,1n,ARC_SYSTEM_EMITTER,address),{...log(address,hash(3),0,1n),removed:true},log(address,hash(4),0,1n,usdc)];
    const data=await scanFinanceInbox(address,r);expect(data.proofs).toHaveLength(0);expect(data.coverage.checkedTransactions).toBe(0);
  });
  it('caps receipt requests, deduplicates transaction candidates and labels truncation',async()=>{
    const address=wallet(),r=reader(address);let receipts=0;r.logs=async()=>Array.from({length:30},(_,i)=>log(address,hash(i+1),i,1n)).concat(log(address,hash(1),35,1n));
    r.receipt=async h=>{receipts++;return receipt(address,h);};const data=await scanFinanceInbox(address,r);
    expect(receipts).toBe(INBOX_TRANSACTION_LIMIT);expect(data.coverage.candidateTransactions).toBe(30);expect(data.coverage.truncated).toBe(true);
  });
  it('does not convert receipt failures into a successful zero or overwrite the last snapshot',async()=>{
    const address=wallet(),db=database(address),r=reader(address),now=Date.now();try{
      const before=await refreshFinanceInbox(db,'a',address,r,now);
      const broken=reader(address);broken.latest=async()=>{throw new Error('RPC down');};
      await expect(refreshFinanceInbox(db,'a',address,broken,now+31000)).rejects.toThrow('RPC down');
      expect(readFinanceInbox(db,'a',address).coverage).toEqual(before.coverage);expect(readFinanceInbox(db,'a',address).items).toHaveLength(1);
      broken.latest=r.latest;broken.receipt=async()=>{throw new Error('No receipt');};await expect(scanFinanceInbox(address,broken)).rejects.toThrow('Mevcut kayıt korunuyor');
    }finally{db.close();}
  });
  it('scopes wallets and evidence to the account, coalesces refreshes and never credits suggestions',async()=>{
    const address=wallet(),db=database(address),r=reader(address),now=Date.now();let queries=0;const logs=r.logs;r.logs=async(...args)=>{queries++;return logs(...args);};try{
      const request=createCollection(db,'a',draft);db.run('UPDATE arc_collection_requests SET created_at=? WHERE id=?',['2026-01-01T00:00:00Z',request.id]);
      const [one,two]=await Promise.all([refreshFinanceInbox(db,'a',address,r,now),refreshFinanceInbox(db,'a',address,r,now)]);
      expect(queries).toBe(1);expect(one.items).toEqual(two.items);expect(one.items[0].suggestions[0].requestId).toBe(request.id);expect(getCollection(db,'a',request.id).receivedRaw18).toBe('0');
      await refreshFinanceInbox(db,'a',address,r,now+1000);expect(queries).toBe(1);
      expect(()=>readFinanceInbox(db,'b',address)).toThrow();expect(readFinanceInbox(db,'b').items).toHaveLength(0);expect(()=>inboxProof(db,'b',address,hash(1),0)).toThrow();
      const proof=inboxProof(db,'a',address,hash(1),0);attachCollectionProofs(db,'a',request.id,[proof]);expect(readFinanceInbox(db,'a',address).items[0].linkedRequestId).toBe(request.id);expect(getCollection(db,'a',request.id).receivedRaw18).toBe('0');
    }finally{db.close();}
  });
  it('suggests only eligible time windows with exact amount or specified payer, excluding closed/foreign requests',()=>{
    const address=wallet(),db=database(address);try{
      const request=createCollection(db,'a',draft),proof={hash:hash(1),logIndex:0,from:payer,to:address,raw18:'1000000000000000000',gasRaw18:'1',gasPayer:payer,block:'5000',timestamp:'2026-10-10T12:00:00.000Z',decision:'review',reason:'Review'} as CollectionProof;
      const valid={...request,createdAt:'2026-10-01T00:00:00Z',due:'2026-10-11'};
      expect(inboxSuggestions(proof,[valid])[0].amountMatches).toBe(true);
      expect(inboxSuggestions(proof,[{...valid,createdAt:'2026-10-11T00:00:00Z'},{...valid,due:'2026-10-09'},{...valid,cancelled:true},{...valid,recipient:wallet()}])).toHaveLength(0);
      expect(inboxSuggestions({...proof,raw18:'1',from:wallet()},[valid])).toHaveLength(0);
    }finally{db.close();}
  });
  it('keeps original snapshots in append-only decisions and fixes duplicate retries at the 100-event cap',()=>{
    const address=wallet(),db=database(address);try{
      const request=createCollection(db,'a',draft),proof={hash:hash(1),logIndex:0,from:payer,to:address,raw18:'1',gasRaw18:'1',gasPayer:payer,block:'5000',timestamp:'2026-10-10T12:00:00.000Z',decision:'review',reason:'Review'} as CollectionProof;
      const hundred=Array.from({length:100},(_,i)=>({...proof,logIndex:i}));attachCollectionProofs(db,'a',request.id,hundred);
      expect(attachCollectionProofs(db,'a',request.id,[proof,proof]).proofs).toHaveLength(100);
      expect(()=>attachCollectionProofs(db,'a',request.id,[proof,{...proof,logIndex:100}])).toThrow('100');
      const accepted=decideCollectionProof(db,'a',request.id,{hash:proof.hash,logIndex:0,decision:'accepted'});expect(accepted.audit?.at(-1)?.previousDecision).toBe('review');
      decideCollectionProof(db,'a',request.id,{hash:proof.hash,logIndex:0,decision:'rejected'});const unlinked=decideCollectionProof(db,'a',request.id,{hash:proof.hash,logIndex:0,decision:'unlink'});
      expect(unlinked.proofs).toHaveLength(99);expect(unlinked.audit?.slice(-3).map(a=>a.action)).toEqual(['accepted','rejected','unlinked']);expect(unlinked.audit?.at(-1)?.proof?.raw18).toBe('1');
      const first=collectionAudit(db,'a',request.id);expect(first.items).toHaveLength(50);expect(first.nextCursor).not.toBeNull();
      const second=collectionAudit(db,'a',request.id,first.nextCursor);expect(second.items).toHaveLength(50);expect(new Set([...first.items,...second.items].map(a=>a.id)).size).toBe(100);
      expect(()=>collectionAudit(db,'b',request.id,first.nextCursor)).toThrow();expect(()=>collectionAudit(db,'a',request.id,'invalid')).toThrow();
      expect(()=>db.run('UPDATE arc_collection_audit SET action=? WHERE user_id=?',['accepted','a'])).toThrow('append-only');
      expect(()=>getCollection(db,'b',request.id)).toThrow();
    }finally{db.close();}
  });
});
const NOW=Date.parse('2026-12-22T10:00:00.000Z'),STEP=31000;
/** Reader at a given head whose window holds the given [transaction number, block] pairs. */
function readerAt(recipient:string,head:bigint,transactions:[number,bigint][],failing:number[]=[]):InboxReader{
  const blocks=new Map(transactions.map(([n,block])=>[hash(n),block]));
  return {chainId:async()=>5042,latest:async()=>({number:head,hash:blockHash,timestamp:1780000000n}),
    logs:async(_w,from,to)=>transactions.filter(([,block])=>block>=from&&block<=to).map(([n,block])=>({...log(recipient,hash(n),0,BigInt(n)),blockNumber:block})),
    receipt:async h=>{if(failing.some(n=>hash(n)===h))throw new Error('No receipt');return {...receipt(recipient,h,BigInt(h)),blockNumber:blocks.get(h)!};},
    block:async n=>({number:n,hash:blockHash,timestamp:1780000000n+n})};
}
const proofOf=(to:string,n:number,block=n)=>({hash:hash(n),logIndex:0,from:payer,to,raw18:String(n),gasRaw18:'1',gasPayer:payer,block:String(block),timestamp:'2026-10-10T12:00:00.000Z',decision:'review',reason:'Review',interface:'native'}) as CollectionProof;
function scanOf(to:string,proofs:CollectionProof[],from:number,until:number,at=NOW):InboxScan{return {proofs,ranges:[{from:String(from),to:String(until)}],coverage:{wallet:to,fromBlock:String(from),toBlock:String(until),fetchedAt:new Date(at).toISOString(),checkedTransactions:proofs.length,candidateTransactions:proofs.length,failedTransactions:0,truncated:false,blockWindow:INBOX_BLOCK_WINDOW,transactionLimit:INBOX_TRANSACTION_LIMIT}};}
describe('Finance inbox retention across scans',()=>{
  it('keeps a payment that left the scan window with its own observation time and unchanged evidence, once per payment, and reports the unread gap',async()=>{
    const address=wallet(),db=database(address);try{
      const first=await refreshFinanceInbox(db,'a',address,readerAt(address,5000n,[[1,4990n],[2,5000n]]),NOW);expect(first.gaps).toEqual([]);
      const overlapping=await refreshFinanceInbox(db,'a',address,readerAt(address,5500n,[[1,4990n],[2,5000n],[3,5400n]]),NOW+STEP);
      expect(overlapping.items.map(i=>i.proof.hash)).toEqual([hash(3),hash(2),hash(1)]);expect(overlapping.gaps).toEqual([]);
      const later=await refreshFinanceInbox(db,'a',address,readerAt(address,9000n,[[4,8999n]]),NOW+2*STEP);
      expect(later.items.map(i=>[i.proof.hash,i.observedAt])).toEqual([[hash(4),NOW+2*STEP],[hash(3),NOW+STEP],[hash(2),NOW],[hash(1),NOW]].map(([h,at])=>[h,new Date(at as number).toISOString()]) as [string,string][]);
      expect(later.gaps).toEqual([{from:'5501',to:String(9000-INBOX_BLOCK_WINDOW)}]);expect(later.coverage?.toBlock).toBe('9000');
      expect(inboxProof(db,'a',address,hash(1),0)).toEqual(first.items.find(i=>i.proof.hash===hash(1))!.proof);
      expect(readFinanceInbox(db,'b').items).toHaveLength(0);expect(()=>inboxProof(db,'b',address,hash(1),0)).toThrow();
    }finally{db.close();}
  });
  it('merges per account even when two accounts watch the same wallet',async()=>{
    const address=wallet(),db=database(address);db.run('UPDATE users SET wallet_address=? WHERE id=?',[address,'b']);try{
      await refreshFinanceInbox(db,'a',address,readerAt(address,5000n,[[1,5000n]]),NOW);
      await refreshFinanceInbox(db,'b',address,readerAt(address,9000n,[[2,9000n]]),NOW+STEP);
      expect(readFinanceInbox(db,'a',address).items.map(i=>i.proof.hash)).toEqual([hash(1)]);
      expect(readFinanceInbox(db,'b',address).items.map(i=>i.proof.hash)).toEqual([hash(2)]);expect(readFinanceInbox(db,'b',address).gaps).toEqual([]);
    }finally{db.close();}
  });
  it('reads and extends a snapshot stored before observation times and ranges existed',async()=>{
    const address=wallet(),db=database(address);try{
      const {ranges:_,...legacy}=scanOf(address,[proofOf(address,1,4000)],3977,5000);
      db.run('INSERT INTO arc_finance_inbox VALUES(?,?,?,?)',['a',address,JSON.stringify(legacy),legacy.coverage.fetchedAt]);
      const before=readFinanceInbox(db,'a',address);expect(before.items[0].observedAt).toBe(legacy.coverage.fetchedAt);expect(before.gaps).toEqual([]);
      const after=await refreshFinanceInbox(db,'a',address,readerAt(address,9000n,[[2,9000n]]),NOW+STEP);
      expect(after.items.map(i=>i.observedAt)).toEqual([new Date(NOW+STEP).toISOString(),legacy.coverage.fetchedAt]);
      expect(after.gaps).toEqual([{from:'5001',to:String(9000-INBOX_BLOCK_WINDOW)}]);expect(inboxProof(db,'a',address,hash(1),0)).toEqual(legacy.proofs[0]);
    }finally{db.close();}
  });
  it('reports a block whose payment could not be verified as unread until a later scan verifies it',async()=>{
    const address=wallet(),db=database(address),transactions:[number,bigint][]=[[1,4500n],[2,4600n],[3,4700n]];try{
      const partial=await refreshFinanceInbox(db,'a',address,readerAt(address,5000n,transactions,[2]),NOW);
      expect(partial.items).toHaveLength(2);expect(partial.gaps).toEqual([{from:'4600',to:'4600'}]);
      const healed=await refreshFinanceInbox(db,'a',address,readerAt(address,5010n,transactions),NOW+STEP);
      expect(healed.items).toHaveLength(3);expect(healed.gaps).toEqual([]);
    }finally{db.close();}
  });
  it('does not lose items when another process stores its refresh while this scan is still reading',async()=>{
    const folder=mkdtempSync(join(tmpdir(),'carpan-inbox-')),path=join(folder,'test.sqlite'),address=wallet(),one=new Database(path),two=new Database(path);
    try{
      one.run('CREATE TABLE users(id TEXT PRIMARY KEY,wallet_address TEXT,wallet_verified_at TEXT)');one.run('INSERT INTO users VALUES(?,?,?)',['a',address,'2026-01-01']);initCollections(one);initFinanceInbox(one);
      const reader=readerAt(address,5000n,[[1,5000n]]),block=reader.block;
      reader.block=async n=>{storeInboxScan(two,'a',address,scanOf(address,[proofOf(address,2,5005)],4990,5010,NOW+5000));return block(n);};
      const result=await refreshFinanceInbox(one,'a',address,reader,NOW);
      expect(result.items.map(i=>i.proof.hash)).toEqual([hash(2),hash(1)]);
      // The later scan stays the reported coverage and refresh time although it was stored first.
      expect(result.coverage?.toBlock).toBe('5010');expect(result.refreshAfter).toBe(new Date(NOW+5000+30000).toISOString());expect(result.gaps).toEqual([]);
    }finally{one.close();two.close();rmSync(folder,{recursive:true,force:true});}
  });
  it('joins adjacent ranges, keeps the newest payments at the cap and prefers the latest chain read of a changed event',()=>{
    const address=wallet(),many=Array.from({length:FINANCE_INBOX_RETENTION},(_,i)=>proofOf(address,i+1));
    const first=mergeInboxScan(null,scanOf(address,many,1,2000));
    const merged=mergeInboxScan(first,scanOf(address,[proofOf(address,5000)],2001,5000,NOW+STEP));
    expect(merged.ranges).toEqual([{from:'1',to:'5000'}]);expect(merged.proofs).toHaveLength(FINANCE_INBOX_RETENTION);
    expect(merged.proofs[0].hash).toBe(hash(5000));expect(merged.proofs.some(p=>p.hash===hash(1))).toBe(false);expect(Object.keys(merged.observedAt)).toHaveLength(FINANCE_INBOX_RETENTION);
    const moved=mergeInboxScan(mergeInboxScan(null,scanOf(address,[proofOf(address,7,70)],1,100)),scanOf(address,[proofOf(address,7,71)],1,100,NOW+STEP));
    expect(moved.proofs).toHaveLength(1);expect(moved.proofs[0].block).toBe('71');expect(moved.observedAt[`${hash(7)}:0`]).toBe(new Date(NOW+STEP).toISOString());
  });
});
/** Deterministic generator, so a failing case can be repeated. */
function random(seed:number){return (below:number)=>{seed=seed*1664525+1013904223>>>0;return Math.floor(seed/4294967296*below);};}
describe('Finance inbox gap disclosure at the range cap',()=>{
  const inside=(gaps:FinanceInboxRange[],block:number)=>gaps.some(g=>BigInt(g.from)<=BigInt(block)&&BigInt(block)<=BigInt(g.to));
  const storedRanges=(db:Database)=>(JSON.parse((db.query('SELECT data FROM arc_finance_inbox').get() as {data:string}).data) as {ranges:FinanceInboxRange[]}).ranges.length;
  it('keeps an old gap and every unlisted payment disclosed after one busy scan exceeds the cap',async()=>{
    const address=wallet(),db=database(address);try{
      await refreshFinanceInbox(db,'a',address,readerAt(address,5000n,[]),NOW);
      expect((await refreshFinanceInbox(db,'a',address,readerAt(address,9000n,[]),NOW+STEP)).gaps).toEqual([{from:'5001',to:'7976'}]);
      const busy=Array.from({length:250},(_,i)=>[i+1,BigInt(9001+i*4)] as [number,bigint]);
      const after=await refreshFinanceInbox(db,'a',address,readerAt(address,10000n,busy),NOW+2*STEP),listed=new Set(after.items.map(i=>i.proof.block));
      expect(after.items).toHaveLength(INBOX_TRANSACTION_LIMIT);expect(inside(after.gaps,5001)&&inside(after.gaps,7976)).toBe(true);
      expect(busy.filter(([,block])=>!listed.has(String(block))&&!inside(after.gaps,Number(block)))).toEqual([]);expect(storedRanges(db)).toBeLessThanOrEqual(INBOX_RANGE_LIMIT);
    }finally{db.close();}
  });
  it('discloses unread blocks at the edge of a scan, also after a later clean scan or a lagging node',async()=>{
    const address=wallet(),db=database(address),edges:[number,bigint][]=[[1,3977n],[2,4500n],[3,5000n]],expected=[{from:'3977',to:'3977'},{from:'5000',to:'5000'}];try{
      expect((await refreshFinanceInbox(db,'a',address,readerAt(address,5000n,edges,[1,3]),NOW)).gaps).toEqual(expected);
      expect((await refreshFinanceInbox(db,'a',address,readerAt(address,4999n,[]),NOW+STEP)).gaps).toEqual([expected[1]]);
    }finally{db.close();}
  });
  it('never leaves an unread block out of the reported gaps, checked against every block of random scans',()=>{
    let capped=0;
    for(let seed=1;seed<=12;seed++){
      const next=random(seed),address=wallet(),db=database(address),covered=new Set<number>();let head=3000,first=Infinity,last=0,cut=false;
      for(let n=0;n<25;n++){
        // Mostly forward heads, some lagging nodes; quiet and very busy windows.
        head=Math.max(INBOX_BLOCK_WINDOW,head+next(2600)-300);const from=head-INBOX_BLOCK_WINDOW+1,busy=[0,0,3,40,400][next(5)],missed=new Set(Array.from({length:busy},()=>from+next(INBOX_BLOCK_WINDOW)));
        const ranges:FinanceInboxRange[]=[];let start=from;
        for(const block of [...missed].sort((a,b)=>a-b)){if(block>start)ranges.push({from:String(start),to:String(block-1)});start=block+1;}
        if(start<=head)ranges.push({from:String(start),to:String(head)});
        for(let block=from;block<=head;block++)if(!missed.has(block))covered.add(block);
        first=Math.min(first,from);last=Math.max(last,head);
        storeInboxScan(db,'a',address,{...scanOf(address,[],from,head,NOW+(n-next(3))*STEP),ranges});
        const gaps=readFinanceInbox(db,'a',address).gaps,reported=new Set<number>();
        for(const [i,g] of gaps.entries()){expect(Number(g.from)).toBeLessThanOrEqual(Number(g.to));if(i)expect(Number(g.from)).toBeGreaterThan(Number(gaps[i-1].to)+1);for(let block=Number(g.from);block<=Number(g.to);block++)reported.add(block);}
        let hidden=0,extra=0;for(let block=first;block<=last;block++){if(!covered.has(block)&&!reported.has(block))hidden++;if(covered.has(block)&&reported.has(block))extra++;}
        expect({seed,n,hidden}).toEqual({seed,n,hidden:0});expect(Math.min(first,...reported)).toBe(first);expect(Math.max(last,...reported)).toBe(last);
        const kept=storedRanges(db);expect(kept).toBeLessThanOrEqual(INBOX_RANGE_LIMIT);if(kept===INBOX_RANGE_LIMIT)cut=true;
        // Below the cap nothing is widened: the report is exact.
        if(!cut)expect({seed,n,extra}).toEqual({seed,n,extra:0});else capped++;
      }
      db.close();
    }
    expect(capped).toBeGreaterThan(20);
  },30000);
});
/** Copy of the algorithm before suggestions were precomputed; the results must stay identical. */
function previousSuggestions(proof:CollectionProof,requests:CollectionRequest[]){
  const matches=requests.filter(r=>!r.cancelled&&r.recipient===proof.to&&BigInt(r.expectedRaw6)*1000000000000n>BigInt(r.receivedRaw18)).map(r=>{
    const remaining=BigInt(r.expectedRaw6)*1000000000000n-BigInt(r.receivedRaw18),afterRequest=Date.parse(proof.timestamp)>=Date.parse(r.createdAt),beforeDue=!r.due||Date.parse(proof.timestamp)<=Date.parse(`${r.due}T23:59:59.999Z`);
    return {requestId:r.id,reference:r.reference,customer:r.customer,invoice:r.invoice,remainingRaw18:remaining.toString(),amountMatches:BigInt(proof.raw18)===remaining,payerMatches:!!r.payer&&r.payer===proof.from,afterRequest,beforeDue};
  });
  return matches.filter(m=>m.afterRequest&&m.beforeDue&&(m.amountMatches||m.payerMatches)).sort((a,b)=>Number(b.amountMatches)*4+Number(b.payerMatches)*2-Number(a.amountMatches)*4-Number(a.payerMatches)*2||a.reference.localeCompare(b.reference)).slice(0,3);
}
describe('Finance inbox suggestions at account limits',()=>{
  /** Rows as createCollection stores them; accepted proofs make some partly, exactly or over paid. */
  function fill(db:Database,recipients:string[],payers:string[],count:number,next:(below:number)=>number){
    for(let i=0;i<count;i++){
      const recipient=recipients[next(recipients.length)],amount=1000000*(1+next(4)),day=(n:number)=>`2026-10-${String(1+n).padStart(2,'0')}`;
      db.run('INSERT INTO arc_collection_requests(id,user_id,share_token,reference,customer,invoice,recipient,payer,expected_raw6,due,created_at,cancelled) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
        ['r'+i,'a','s'+i,'CP-'+'aAbBÇ'[next(5)]+next(Math.ceil(count/3)),'Client '+i,'INV '+i,recipient,next(3)?payers[next(payers.length)]:'',String(amount),next(2)?day(next(28)):'',day(next(28))+'T12:00:00.000Z',next(8)?0:1]);
      if(!next(4))db.run('INSERT INTO arc_collection_proofs VALUES(?,?,?,?,?)',['a','r'+i,hash(1000000+i),0,JSON.stringify({...proofOf(recipient,1),raw18:String(1000000*(1+next(4)))+'000000000000',decision:next(3)?'accepted':'review'})]);
    }
  }
  it('returns exactly the previous suggestions for random requests and payments',()=>{
    const recipients=[wallet(),wallet()],payers=[payer,wallet(),wallet()];let suggested=0;
    for(let seed=1;seed<=15;seed++){
      const next=random(seed),db=database(recipients[0]);try{
        fill(db,recipients,payers,90,next);const requests=listCollections(db,'a');
        const proofs=Array.from({length:120},(_,i)=>({...proofOf(recipients[next(2)],i+1),from:payers[next(3)],raw18:String(1000000*(1+next(4)))+'000000000000',timestamp:`2026-10-${String(1+next(28)).padStart(2,'0')}T${next(2)?'12:00:00.000':'23:59:59.999'}Z`}));
        for(const proof of proofs){const expected=previousSuggestions(proof,requests);suggested+=expected.length;expect(inboxSuggestions(proof,requests)).toEqual(expected);}
        const mine=proofs.filter(p=>p.to===recipients[0]);storeInboxScan(db,'a',recipients[0],scanOf(recipients[0],mine,1,200));
        for(const item of readFinanceInbox(db,'a',recipients[0]).items)expect(item.suggestions).toEqual(previousSuggestions(item.proof,requests));
      }finally{db.close();}
    }
    expect(suggested).toBeGreaterThan(1000);
  },30000);
  it('reads an inbox at both account limits without blocking the server for long',()=>{
    const address=wallet(),db=database(address);try{
      fill(db,[address],[payer],500,random(7));storeInboxScan(db,'a',address,scanOf(address,Array.from({length:FINANCE_INBOX_RETENTION},(_,i)=>({...proofOf(address,i+1),raw18:'1000000000000000000'})),1,2000));
      const times=Array.from({length:3},()=>{const start=performance.now();expect(readFinanceInbox(db,'a',address).items).toHaveLength(FINANCE_INBOX_RETENTION);return performance.now()-start;});
      expect(Math.min(...times)).toBeLessThan(400); // Measured 1.4 s or more before, about 30 ms now.
    }finally{db.close();}
  },30000);
  it('looks up one kept payment without loading requests or building suggestions',()=>{
    const address=wallet(),db=database(address);try{
      storeInboxScan(db,'a',address,scanOf(address,[proofOf(address,1),proofOf(address,2)],1,5));db.run('DROP TABLE arc_collection_proofs');
      expect(inboxProof(db,'a',address,hash(2),0)).toEqual(proofOf(address,2));expect(()=>inboxProof(db,'a',address,hash(2),1)).toThrow('Gelen kutusunda');expect(()=>inboxProof(db,'b',address,hash(2),0)).toThrow('bağlı değil');
    }finally{db.close();}
  });
});
