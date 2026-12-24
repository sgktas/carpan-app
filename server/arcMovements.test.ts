import {afterEach,beforeEach,expect,setSystemTime,test} from 'bun:test';
import {Database} from 'bun:sqlite';
import {AnswerTooLarge,arcMovements,arcRpc,freeArcRpc,initArcMovements,readLimited,shapeMovements,type RpcCall} from './arcMovements';
import sample from './fixtures/arc-live-20261222.json';

const NATIVE='0xfffffffffffffffffffffffffffffffffffffffe',USDC='0x3600000000000000000000000000000000000000',TRANSFER='0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const A='0x'+'a1'.repeat(20),B='0x'+'b2'.repeat(20),TOKEN='0x'+'c3'.repeat(20),HASH='0x'+'1'.repeat(64);
const word=(value:bigint|string)=>'0x'+BigInt(value).toString(16).padStart(64,'0');
let index=0;
const log=(address:string,value:bigint,extra:Record<string,unknown>={})=>({address,topics:[TRANSFER,word(A),word(B)],data:word(value),transactionHash:HASH,logIndex:word(BigInt(++index)),blockNumber:'0x10',...extra});
const meta=new Map(Object.entries(sample.tokens as Record<string,{symbol:string;decimals:number|null}>));
const one=(logs:unknown[],known=new Map<string,{symbol:string;decimals:number|null}>())=>shapeMovements(logs,known)[HASH];
const abiText=(text:string)=>'0x'+(32).toString(16).padStart(64,'0')+text.length.toString(16).padStart(64,'0')+Buffer.from(text).toString('hex').padEnd(64,'0');

const HEAD='0xffffff';
let db:Database;
afterEach(()=>{setSystemTime();});
beforeEach(()=>{db=new Database(':memory:');initArcMovements(db);});

test('every recorded transaction has the same movements as the explorer',()=>{
  const shaped=shapeMovements(sample.logs,meta),explorer=sample.explorer as unknown as Record<string,[string,string,string,number|null,string|null,string|null][]>;
  expect(sample.transactions).toHaveLength(190);
  for(const {hash} of sample.transactions){
    // The explorer cuts USDC to six decimals; the chain log carries eighteen.
    const mine=(shaped[hash]||[]).map(m=>[m.from,m.to,m.nftId,m.raw===null?null:m.token===USDC?(BigInt(m.raw)/10n**12n).toString():m.raw].join());
    expect(mine.sort()).toEqual(explorer[hash].map(([from,to,,,raw,nft])=>[from,to,nft,nft===null?raw:null].join()).sort());
  }
});

test('native USDC keeps its eighteen decimals and its ERC-20 twin is dropped once',()=>{
  const usdc={from:A,to:B,token:USDC,symbol:'USDC',decimals:18,nftId:null,trusted:true};
  expect(one([log(NATIVE,5n*10n**12n),log(USDC,5n)])).toEqual([{...usdc,raw:'5000000000000'}]);
  // Two equal payments are two payments: each twin removes one record only.
  expect(one([log(NATIVE,5n*10n**12n),log(USDC,5n),log(NATIVE,5n*10n**12n),log(USDC,5n)])).toHaveLength(2);
  expect(one([log(USDC,5n)])).toEqual([{...usdc,raw:'5000000000000'}]);
  expect(one([log(NATIVE,5n*10n**12n),log(USDC,7n)])).toHaveLength(2);
});

test('a record with four topics is an NFT and carries no amount',()=>{
  expect(one([log(TOKEN,0n,{topics:[TRANSFER,word(A),word(B),word(77n)],data:'0x'})],new Map([[TOKEN,{symbol:'ART',decimals:null}]]))).toEqual([{from:A,to:B,token:TOKEN,symbol:'ART',decimals:null,raw:null,nftId:'77',trusted:true}]);
});

test('a token that borrows a known name is marked',()=>{
  for(const symbol of ['USDC','usdc','U\u200bSDC','ＵＳＤＣ','USD\u0421','EURC','cirBTC'])expect(one([log(TOKEN,1n)],new Map([[TOKEN,{symbol,decimals:6}]]))[0].trusted).toBe(false);
  const eurc='0xbef5f6d51cb62b58e6a8f77868681825c6fe21c1';
  expect(one([log(eurc,1n)],new Map([[eurc,{symbol:'EURC',decimals:6}]]))[0].trusted).toBe(true);
  expect(one([log(TOKEN,1n)],new Map([[TOKEN,{symbol:'LINK',decimals:18}]]))[0].trusted).toBe(true);
});

test('malformed logs are skipped and do not break the others',()=>{
  expect(one([null,{},{address:TOKEN},log(TOKEN,1n,{topics:[TRANSFER]}),log(TOKEN,1n,{removed:true}),log(TOKEN,1n,{data:'0x'}),log(TOKEN,9n)])).toHaveLength(1);
});

/** Answers logs from `logs`, token questions from `tokens`; everything asked is kept. */
function fakeRpc(logs:unknown[],tokens:Record<string,{symbol:unknown;decimals:unknown}>={}){
  const asked:{method:string;params:unknown[]}[][]=[];
  const rpc:RpcCall=async calls=>{asked.push(calls);return calls.map(call=>{
    if(call.method==='eth_blockNumber')return HEAD;
    if(call.method==='eth_getLogs')return logs;
    const {to,data}=call.params[0] as {to:string;data:string},token=tokens[to];
    return data==='0x95d89b41'?token?.symbol:token?.decimals;
  });};
  return {rpc,asked};
}

test('token names are cleaned, asked once and remembered',async()=>{
  const logs=[log(TOKEN,1n)],{rpc,asked}=fakeRpc(logs,{[TOKEN]:{symbol:abiText('A\u0001B'+'x'.repeat(28)),decimals:word(18n)}});
  const first=(await arcMovements(1,20,rpc)).movements[HASH][0];
  expect(first.symbol).toBe(('AB'+'x'.repeat(28)).slice(0,24));expect(first.decimals).toBe(18);
  expect(asked).toHaveLength(2);
  initArcMovements(db); // a restart
  await arcMovements(1,20,rpc);
  expect(asked).toHaveLength(3);
});

test('impossible decimals stay unknown and a bytes32 symbol is read',async()=>{
  const {rpc}=fakeRpc([log(TOKEN,1n)],{[TOKEN]:{symbol:'0x'+Buffer.from('MKR').toString('hex').padEnd(64,'0'),decimals:word(200n)}});
  expect((await arcMovements(1,20,rpc)).movements[HASH][0]).toMatchObject({symbol:'MKR',decimals:null});
});

test('a failed name lookup keeps the movement and is asked again later',async()=>{
  let names=0;const rpc:RpcCall=async calls=>{if(calls[0].method==='eth_blockNumber')return [HEAD,[log(TOKEN,1n)]];names++;throw Error('busy');};
  expect((await arcMovements(1,20,rpc)).movements[HASH][0]).toMatchObject({symbol:'',decimals:null});
  await arcMovements(2,21,rpc);
  expect(names).toBe(2);
});

test('the newest 120 blocks are asked, viewers share one request',async()=>{
  const {rpc,asked}=fakeRpc([]);
  const [one,two]=await Promise.all([arcMovements(1,1000,rpc),arcMovements(1,1000,rpc)]);
  expect(one).toEqual({movements:{},from:881,to:1000});expect(two).toBe(one);
  await arcMovements(1,1000,rpc);
  expect(asked).toHaveLength(1);
  expect(asked[0][1].params[0]).toMatchObject({fromBlock:'0x371',toBlock:'0x3e8',topics:[TRANSFER]});
});

test('when the range is refused the newest 50 blocks are asked ten at a time',async()=>{
  const ranges:string[][]=[];
  const rpc:RpcCall=async calls=>calls.map(call=>{if(call.method==='eth_blockNumber')return HEAD;const {fromBlock,toBlock}=call.params[0] as {fromBlock:string;toBlock:string};ranges.push([fromBlock,toBlock]);return Number(toBlock)-Number(fromBlock)>9?new Error('up to a 10 block range'):[];});
  expect(await arcMovements(1,1000,rpc)).toEqual({movements:{},from:951,to:1000});
  expect(ranges).toHaveLength(6);expect(ranges[1]).toEqual(['0x3b7','0x3c0']);expect(ranges[5]).toEqual(['0x3df','0x3e8']);
});

test('viewers share a failed request too; it is asked again with the next refresh',async()=>{
  let count=0;const rpc:RpcCall=async()=>{count++;throw Error('down');};
  for(let viewer=0;viewer<20;viewer++)await expect(arcMovements(1,20,rpc)).rejects.toThrow('down');
  expect(count).toBe(1);
  await expect(arcMovements(1,21,rpc)).rejects.toThrow('down');expect(count).toBe(2);
  setSystemTime(new Date(Date.now()+6_000));await expect(arcMovements(1,20,rpc)).rejects.toThrow('down');expect(count).toBe(3);
});

test('a node that says "too many requests" is left alone for half a minute',async()=>{
  for(const answer of ['rate limit exceeded','Too Many Requests','Arc RPC answered 429.']){
    let count=0,busy=true;const rpc:RpcCall=async calls=>{count++;if(busy)throw Error(answer);return calls.map(call=>call.method==='eth_blockNumber'?HEAD:[]);};
    await expect(arcMovements(1,30,rpc)).rejects.toThrow(answer);busy=false;
    for(const head of [40,50,60])await expect(arcMovements(1,head,rpc)).rejects.toThrow(answer);
    expect(count).toBe(1);
    setSystemTime(new Date(Date.now()+31_000));expect(await arcMovements(1,70,rpc)).toMatchObject({to:70});expect(count).toBe(2);
  }
});

test('a rate limit is not answered with five more requests',async()=>{
  let count=0;const rpc:RpcCall=async calls=>{count+=calls.length;return calls.map(()=>new Error('rate limit exceeded'));};
  await expect(arcMovements(1,1000,rpc)).rejects.toThrow('rate limit');
  expect(count).toBe(2);
});

test('every way a node says "too many" gives it the same rest',async()=>{
  const before=process.env.ARC_MAINNET_RPC_URL,error={code:429,message:'Slow down'};let asked=0,answer=():Response=>new Response();
  const node=Bun.serve({port:0,hostname:'127.0.0.1',fetch:()=>{asked++;return answer();}});process.env.ARC_MAINNET_RPC_URL=node.url.href;
  try{
    const start=Date.now();let round=0;
    for(const next of [()=>Response.json({jsonrpc:'2.0',id:null,error},{status:429}),()=>Response.json([0,1].map(id=>({id,error})),{status:429}),()=>Response.json([0,1].map(id=>({id,error:{message:'Your app has exceeded its compute units per second capacity.'}})))]){
      answer=next;asked=0;setSystemTime(start+(++round)*60_000);
      for(const at of [100,110,120])await expect(arcMovements(at,at+5,arcRpc)).rejects.toThrow();
      expect([round,asked]).toEqual([round,1]);
    }
  }finally{node.stop(true);if(before===undefined)delete process.env.ARC_MAINNET_RPC_URL;else process.env.ARC_MAINNET_RPC_URL=before;}
});

test('steady reading stays on the free node when the server uses another one',async()=>{
  const before=process.env.ARC_MAINNET_RPC_URL,real=globalThis.fetch,asked:string[]=[];process.env.ARC_MAINNET_RPC_URL='https://paid.example/key';
  globalThis.fetch=(async(url:string)=>{asked.push(url);return Response.json([{id:0,result:'0x1'}]);}) as unknown as typeof fetch;
  try{
    expect(await freeArcRpc([{method:'eth_blockNumber',params:[]}])).toEqual(['0x1']);await arcRpc([{method:'eth_blockNumber',params:[]}]);
    expect(asked).toEqual(['https://rpc.mainnet.arc.io','https://paid.example/key']);
  }finally{globalThis.fetch=real;if(before===undefined)delete process.env.ARC_MAINNET_RPC_URL;else process.env.ARC_MAINNET_RPC_URL=before;}
});

test('names of new tokens are asked a few at a time',async()=>{
  const logs=Array.from({length:30},(_,i)=>log('0x'+(i+1).toString(16).padStart(40,'0'),1n)),{rpc,asked}=fakeRpc(logs);
  await arcMovements(1,20,rpc);
  expect(asked[1]).toHaveLength(20);
});

test('marks, look-alike letters and stand-in signs do not hide a borrowed name',()=>{
  const flag=(symbol:string)=>one([log(TOKEN,1n)],new Map([[TOKEN,{symbol,decimals:6}]]))[0].trusted;
  for(const symbol of ['USḌC','ÚSDC','USD₵','U$DC','U.S.D.C','c1rBTC','clrBTC','ЕURС'])expect([symbol,flag(symbol)]).toEqual([symbol,false]);
  for(const symbol of ['WUSD','AUSD','LINK','代币测试','USDT','EUR','ARC','bbqUSDC'])expect([symbol,flag(symbol)]).toEqual([symbol,true]);
});

test('one token with an oversized name does not hide the names of the others',async()=>{
  const bad='0x'+'d4'.repeat(20),logs=[log(bad,1n),log(TOKEN,1n)];
  const rpc:RpcCall=async calls=>{
    if(calls[0].method==='eth_blockNumber')return [HEAD,logs];
    if(calls.some(call=>(call.params[0] as {to:string}).to===bad))throw new AnswerTooLarge();
    return [abiText('GOOD'),word(18n)];
  };
  const rows=(await arcMovements(1,20,rpc)).movements[HASH];
  expect(rows.map(row=>row.symbol)).toEqual(['','GOOD']);
  expect(db.query('SELECT symbol FROM arc_token_meta WHERE address=?').get(bad)).toEqual({symbol:''});
});

test('an endless answer is cut while it is read',async()=>{
  let sent=0;const body=new ReadableStream({pull(controller){sent++;controller.enqueue(new Uint8Array(1000));}});
  await expect(readLimited(new Response(body),5000)).rejects.toBeInstanceOf(AnswerTooLarge);
  expect(sent).toBeLessThan(10);
  expect(await readLimited(new Response('çok'),10)).toBe('çok');
});

test('blocks the node has not reached yet are not reported as read',async()=>{
  const rpc=(head:unknown):RpcCall=>async()=>[head,[]];
  expect(await arcMovements(1,20,rpc('0xa'))).toEqual({movements:{},from:1,to:10});
  await expect(arcMovements(30,40,rpc('0xa'))).rejects.toThrow('behind');
  await expect(arcMovements(50,60,rpc(new Error('busy')))).rejects.toThrow();
});

test('a name that could be read as part of the amount, or that starts with a known name, is marked',()=>{
  const flag=(symbol:string)=>one([log(TOKEN,1n)],new Map([[TOKEN,{symbol,decimals:6}]]))[0].trusted;
  for(const symbol of ['000 USDC','000USDC','.5M','-USD','free USDC','USDC official','USDC.e','USDC-x','ЕURС_1',',000'])expect([symbol,flag(symbol)]).toEqual([symbol,false]);
  for(const symbol of ['AERO-CL','bbqUSDC','cbBTC','LINK','代币'])expect([symbol,flag(symbol)]).toEqual([symbol,true]);
});

test('blank characters and decorated names cannot pass for a known asset',()=>{
  const shown=(symbol:string)=>one([log(TOKEN,1n)],new Map([[TOKEN,{symbol,decimals:6}]]))[0];
  for(const symbol of ['USDC\u2800','\u3164USDC','\u3164000','USDC\u2705','USDC\u2122','\u115FUSDC','\uFFA0EURC','USDC\u200B'])expect([symbol,shown(symbol).trusted]).toEqual([symbol,false]);
  expect(shown('\u3164\u2800').symbol).toBe('');
  expect(shown('LINK\u2800').symbol).toBe('LINK');
});

test('only letters, digits and ordinary separators make a plain name',()=>{
  const flag=(symbol:string)=>one([log(TOKEN,1n)],new Map([[TOKEN,{symbol,decimals:6}]]))[0].trusted;
  for(const symbol of ['USDC\u02BC','\u02BCUSDC','USDC\u02D1','USDC\u00B9','LINK\u00B9','LI\u2705NK'])expect([symbol,flag(symbol)]).toEqual([symbol,false]);
  for(const symbol of ['USD\u20AE0','AERO-CL','sUSDe','WETH/USDC','代币'])expect([symbol,flag(symbol)]).toEqual([symbol,true]);
});

test('letters come from one writing system, without signs that look like punctuation',()=>{
  const flag=(symbol:string)=>one([log(TOKEN,1n)],new Map([[TOKEN,{symbol,decimals:6}]]))[0].trusted;
  for(const symbol of ['USDC\u01C3','USDC\u01C0','LINK\u4EE3','\u041B\u0418\u041D\u041A','USDC\u05D0'])expect([symbol,flag(symbol)]).toEqual([symbol,false]);
  for(const symbol of ['LINK','EÜRO','代币','トークン','토큰2'])expect([symbol,flag(symbol)]).toEqual([symbol,true]);
});

test('East Asian signs that look like a zero or a dash do not open a name',()=>{
  for(const symbol of ['〇〇〇','ー000','〇'])expect([symbol,one([log(TOKEN,1n)],new Map([[TOKEN,{symbol,decimals:6}]]))[0].trusted]).toEqual([symbol,false]);
});
