import {trustedName} from './token-name';
import type {ExplorerRow,LiveSnapshot,LiveTx,TxMovement} from './chain-explorer';

/** The last minute or so of the chain, joined from the short snapshots the server gives. */
export type LiveBlock={number:number;timestamp:string|null;count:number;gasUsed:string|null;gasPercent:number|null;size:number|null};
export type LiveHistory={blocks:LiveBlock[];txs:LiveTx[];names:Record<string,string>;movements:Record<string,TxMovement[]>;
  /** Block ranges whose movements were read: a transaction inside one without a record moved no token. */
  covered:{from:number;to:number}[];
  /** Newest block that could hold each movement record; tells when it can go. */
  seen:Record<string,number>};

export const MAX_BLOCKS=60,MAX_TXS=150;
const PROXY=/^(ERC1967Proxy|(Optimized)?TransparentUpgradeableProxy|AdminUpgradableProxy|BeaconProxy|SafeProxy|FiatTokenProxy)$/,WALLET=/^(Kernel|SafeL2|SingleOwnerMSCA)$/;
const record=(value:unknown):Record<string,unknown>=>value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};
const digits=(value:unknown):string|null=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?String(value):typeof value==='string'&&/^\d{1,90}$/.test(value)?value:null;
const whole=(value:unknown):number|null=>{const text=digits(value),number=Number(text);return text!==null&&Number.isSafeInteger(number)?number:null;};
const address=(value:unknown):string|null=>typeof value==='string'&&/^0x[0-9a-f]{40}$/i.test(value)?value.toLowerCase():null;

export function toLiveTx(row:ExplorerRow,known:Pick<LiveHistory,'movements'|'covered'>,methods:Record<string,string>):LiveTx|null{
  const {hash,from,block,data}=row;if(!hash||!from||block===null)return null;
  const given=typeof data.method==='string'&&data.method?data.method:null,code=given&&/^0x[0-9a-f]{8}$/i.test(given)?given.toLowerCase():null;
  // Without a target the input is the code of a new contract, not a call.
  const calls=!!row.to,input=typeof data.raw_input==='string'&&/^0x[0-9a-f]{8}/i.test(data.raw_input)?data.raw_input.slice(0,10).toLowerCase():null;
  return {hash,from,to:row.to,created:address(record(data.created_contract).hash),block,position:whole(data.position),timestamp:row.timestamp,
    ok:data.status==='ok'?true:data.status==='error'?false:null,selector:calls?input||code:null,method:calls&&(code||given)?methodName(code||given!,methods):null,value:digits(data.value)||'0',
    fee:digits(record(data.fee).value),gasUsed:digits(data.gas_used),gasLimit:digits(data.gas_limit),gasPrice:digits(data.gas_price),nonce:whole(data.nonce),
    movements:known.movements[hash]||(known.covered.some(range=>block>=range.from&&block<=range.to)?[]:null)};
}

function toLiveBlock(row:ExplorerRow):LiveBlock|null{
  const {data}=row;if(row.block===null)return null;
  const percent=data.gas_used_percentage;
  return {number:row.block,timestamp:row.timestamp,count:whole(data.transactions_count??data.transaction_count)||0,gasUsed:digits(data.gas_used),gasPercent:typeof percent==='number'&&Number.isFinite(percent)?percent:null,size:whole(data.size)};
}

/** Method names come from contracts, so one may be called "constructor"; only a real code is looked up. */
const methodName=(method:string,methods:Record<string,string>):string=>/^0x[0-9a-f]{8}$/.test(method)?methods[method]||method:method;

/** The later value wins unless it says less. */
const fuller=<T extends object>(old:T|undefined,next:T):T=>old?{...next,...Object.fromEntries(Object.entries(next).flatMap(([key,value])=>value===null?[[key,old[key as keyof T]]]:[]))}:next;

function joinRanges(ranges:LiveHistory['covered']):LiveHistory['covered']{
  const out:LiveHistory['covered']=[];
  for(const range of [...ranges].sort((a,b)=>a.from-b.from)){const last=out.at(-1);if(last&&range.from<=last.to+1)last.to=Math.max(last.to,range.to);else out.push({...range});}
  return out;
}

/** A contract picks its own name; one that borrows a known asset's name, or is not plainly written, is shown by its address. */
export function partyName(address:string,value:unknown):string|null{
  const party=record(value),program=record(Array.isArray(party.implementations)?party.implementations[0]:null);
  const clean=(name:unknown)=>typeof name==='string'?[...name.replace(/\p{C}/gu,'').trim()].slice(0,40).join(''):'';
  // A wallet that lends its address to a program does not take the program's name: every such wallet would share it.
  const own=clean(party.name),name=own&&!PROXY.test(own)||party.proxy_type==='eip7702'?own:clean(program.name);
  return name&&!PROXY.test(name)&&!WALLET.test(name)&&trustedName(address.toLowerCase(),name)?name:null;
}

export function mergeLive(previous:LiveHistory|null,given:LiveSnapshot):LiveHistory{
  // While a release is under way the page may be newer than the server's answer.
  const next:LiveSnapshot={...given,methods:given.methods||{},movements:given.movements||{},movementBlocks:given.movementBlocks||null};
  const blockMap=new Map((previous?.blocks||[]).map(block=>[block.number,block]));
  for(const row of next.blocks){const block=toLiveBlock(row);if(block)blockMap.set(block.number,fuller(blockMap.get(block.number),block));}
  const blocks=[...blockMap.values()].sort((a,b)=>b.number-a.number).slice(0,MAX_BLOCKS),oldest=blocks.at(-1)?.number??0;

  const covered=joinRanges([...previous?.covered||[],...next.movementBlocks?[next.movementBlocks]:[]]).filter(range=>range.to>=oldest);
  const movements:LiveHistory['movements']={},seen:LiveHistory['seen']={};
  for(const [hash,rows] of Object.entries({...previous?.movements,...next.movements})){
    const block=previous?.seen[hash]??next.movementBlocks?.to??0;
    if(block>=oldest){movements[hash]=rows;seen[hash]=block;}
  }

  const known={movements:{...previous?.movements,...next.movements},covered},txMap=new Map<string,LiveTx>();
  for(const tx of previous?.txs||[])txMap.set(tx.hash,{...tx,
    movements:tx.movements?.length?tx.movements:known.movements[tx.hash]||tx.movements||(covered.some(range=>tx.block>=range.from&&tx.block<=range.to)?[]:null),
    method:tx.method&&methodName(tx.method,next.methods)});
  const names={...previous?.names};
  for(const row of next.transactions){
    const tx=toLiveTx(row,known,next.methods);if(!tx)continue;
    const old=txMap.get(tx.hash),joined=fuller(old,tx);
    // A bare code says less than the name we already have.
    if(old?.method&&joined.method?.startsWith('0x'))joined.method=old.method;
    if(old?.movements?.length&&!joined.movements?.length)joined.movements=old.movements;
    txMap.set(tx.hash,joined);
    for(const [who,party] of [[tx.from,row.data.from],[tx.to,row.data.to]] as const){const name=who&&partyName(who,party);if(who&&name)names[who]=name;}
  }
  const txs=[...txMap.values()].sort((a,b)=>b.block-a.block||(b.position??0)-(a.position??0)).slice(0,MAX_TXS);
  const used=new Set(txs.flatMap(tx=>[tx.from,tx.to||'',...(tx.movements||[]).flatMap(item=>[item.from,item.to,item.token])]));
  // The records of older blocks are dropped above, so those blocks are unread again; "read, nothing moved" would be a false claim.
  const still=covered.map(range=>({from:Math.max(range.from,oldest),to:range.to}));
  return {blocks,txs,names:Object.fromEntries(Object.entries(names).filter(([who])=>used.has(who))),movements,covered:still,seen};
}

/** Blocks arrive in handfuls; the screen passes them one by one at the chain's own pace, and jumps when it falls far behind. */
export function nextHead(shown:number,latest:number,elapsedMs:number,blockMs:number):number{
  if(!(blockMs>0)||shown>=latest||latest-shown>20)return latest;
  return Math.min(latest,shown+Math.floor(elapsedMs/blockMs));
}
