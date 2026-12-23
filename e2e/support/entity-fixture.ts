import {readFileSync} from 'node:fs';
import {Refusal,type Answer,type Call} from './api';

/** Real answers of carpan.app, recorded on 23 December 2026 and shortened. */
/* eslint-disable @typescript-eslint/no-explicit-any */
export const recorded=JSON.parse(readFileSync(new URL('../fixtures/entity.json',import.meta.url),'utf8')) as Record<string,any>;
export const TX:string=recorded.tx.detail.hash,FAILED:string=recorded.txFail.detail.hash,BLOCK:number=recorded.block.detail.height,BLOCK_HASH:string=recorded.block.detail.hash;
export const WALLET:string=recorded.wallet.overview.address,DELEGATED:string=recorded.delegated.overview.address,CONTRACT:string=recorded.contract.profile.contractAddress,TOKEN:string=recorded.token.profile.contractAddress;

export const empty=(kind:string)=>({...recorded.txLogs,kind,items:[],detail:null,nextCursor:null});
export const answerOf=(kind:string,detail:unknown)=>({...recorded.tx,kind,detail});
export const listOf=(kind:string,items:unknown[],nextCursor:string|null=null)=>({...recorded.txLogs,kind,items,nextCursor});
/** A row in the shape the server gives, for sections without a recorded answer. NOT a real record. */
export const row=(id:string,extra:Record<string,unknown>={})=>({id,title:id,address:null,from:null,to:null,hash:null,token:null,symbol:'',raw:null,decimals:null,nftId:null,block:null,timestamp:null,status:null,data:{},...extra});

const DATA='/onchain/networks/5042/data';
export type Kinds=Record<string,Answer>;
/** Answers `kind=…` reads; the subject is checked by the tests that care. Kinds that are not given get 503. */
export const dataRoute=(kinds:Kinds):Record<string,Answer>=>({[DATA]:async(call:Call)=>{
  const query=new URLSearchParams(call.path.split('?')[1]),answer=kinds[query.get('kind')||''];
  if(answer===undefined)return new Refusal(503,'Veri kaynağı şu anda yanıt vermiyor.');
  return typeof answer==='function'?await (answer as (call:Call)=>unknown)(call):answer;
}});
export const around={head:BLOCK+100,movements:{[TX]:movements()},blocks:Array.from({length:13},(_,index)=>({number:BLOCK+6-index,timestamp:new Date(Date.parse(recorded.block.detail.timestamp)+(6-index)*500).toISOString(),count:index===6?2:index%4,gasPercent:index===6?2.38768:index%4/2}))};
function movements(){return recorded.tx.detail.token_transfers.map((item:any)=>({from:item.from.hash.toLowerCase(),to:item.to.hash.toLowerCase(),token:String(item.token.address_hash||item.token.address).toLowerCase(),symbol:item.token.symbol,decimals:Number(item.total.decimals),raw:item.total.value,nftId:null,trusted:true}));}
export const AROUND=`/onchain/networks/5042/blocks/${BLOCK}/around`;
export const kindsAsked=(calls:Call[])=>calls.filter(call=>call.path.startsWith(DATA)).map(call=>new URLSearchParams(call.path.split('?')[1]).get('kind'));
