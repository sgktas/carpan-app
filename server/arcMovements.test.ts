import {beforeEach,expect,test} from 'bun:test';
import {Database} from 'bun:sqlite';
import {arcMovements,initArcMovements,shapeMovements,type RpcCall} from './arcMovements';
import sample from './fixtures/arc-live-20261222.json';

const NATIVE='0xfffffffffffffffffffffffffffffffffffffffe',USDC='0x3600000000000000000000000000000000000000',TRANSFER='0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const A='0x'+'a1'.repeat(20),B='0x'+'b2'.repeat(20),TOKEN='0x'+'c3'.repeat(20),HASH='0x'+'1'.repeat(64);
const word=(value:bigint|string)=>'0x'+BigInt(value).toString(16).padStart(64,'0');
let index=0;
const log=(address:string,value:bigint,extra:Record<string,unknown>={})=>({address,topics:[TRANSFER,word(A),word(B)],data:word(value),transactionHash:HASH,logIndex:word(BigInt(++index)),blockNumber:'0x10',...extra});
const meta=new Map(Object.entries(sample.tokens as Record<string,{symbol:string;decimals:number|null}>));
const one=(logs:unknown[],known=new Map<string,{symbol:string;decimals:number|null}>())=>shapeMovements(logs,known)[HASH];
const abiText=(text:string)=>'0x'+(32).toString(16).padStart(64,'0')+text.length.toString(16).padStart(64,'0')+Buffer.from(text).toString('hex').padEnd(64,'0');

let db:Database;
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
  let names=0;const rpc:RpcCall=async calls=>{if(calls[0].method==='eth_getLogs')return [[log(TOKEN,1n)]];names++;throw Error('busy');};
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
  expect(asked[0][0].params[0]).toMatchObject({fromBlock:'0x371',toBlock:'0x3e8',topics:[TRANSFER]});
});

test('when the range is refused the newest 50 blocks are asked ten at a time',async()=>{
  const ranges:string[][]=[];
  const rpc:RpcCall=async calls=>calls.map(call=>{const {fromBlock,toBlock}=call.params[0] as {fromBlock:string;toBlock:string};ranges.push([fromBlock,toBlock]);return Number(toBlock)-Number(fromBlock)>9?new Error('up to a 10 block range'):[];});
  expect(await arcMovements(1,1000,rpc)).toEqual({movements:{},from:951,to:1000});
  expect(ranges).toHaveLength(6);expect(ranges[1]).toEqual(['0x3b7','0x3c0']);expect(ranges[5]).toEqual(['0x3df','0x3e8']);
});

test('a failed request is reported and not remembered',async()=>{
  let count=0;const rpc:RpcCall=async()=>{count++;throw Error('down');};
  await expect(arcMovements(1,20,rpc)).rejects.toThrow('down');
  await expect(arcMovements(1,20,rpc)).rejects.toThrow('down');
  expect(count).toBe(2);
});
