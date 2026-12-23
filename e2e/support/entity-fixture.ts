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

const own=(address:string,extra:Record<string,unknown>={})=>answerOf('address',{...recorded.delegated.address.detail,hash:address,...extra});
/** The wallet's own answer was not recorded; it is the other wallet's, under this address. */
export const walletKinds:Kinds={address:own(WALLET,{coin_balance:'5718330000000000000'}),counters:recorded.wallet.counters,transactions:recorded.wallet.transactions,balances:recorded.wallet.balances,
  balanceHistory:listOf('balanceHistory',recorded.wallet.research.balanceHistory.map((item:any,index:number)=>row(`b${index}`,{raw:`${item.raw}000000000000`,block:item.block,timestamp:item.timestamp})).reverse())};
/** Hand-made: no wallet that lent its address to a program was recorded. */
export const lentKinds:Kinds={...walletKinds,address:own(DELEGATED,{proxy_type:'eip7702',is_contract:true,implementations:[{address_hash:CONTRACT,name:'EIP7702StatelessDeleGator'}]})};
export const contractKinds:Kinds={address:recorded.contract.address,counters:recorded.contract.counters,transactions:recorded.contract.transactions};
export const tokenKinds:Kinds={address:own(TOKEN,{is_contract:true,is_verified:true,has_logs:true,name:'FiatTokenProxy',proxy_type:'eip1967_oz',implementations:[{address_hash:CONTRACT,name:null}],creator_address_hash:recorded.token.profile.deployerAddress,creation_transaction_hash:recorded.token.profile.deploymentTransactionHash,token:recorded.token.token.detail}),
  token:recorded.token.token,tokenCounters:recorded.token.counters,holders:recorded.token.holders,transfers:recorded.token.transfers};
/** Our own reads about an address: identity, transfers, follow list, name, projects. */
export const addressRoutes=(address:string,extra:Record<string,Answer>={}):Record<string,Answer>=>({[`/arc/wallets/${address}`]:address===WALLET?recorded.wallet.overview:{...recorded.delegated.overview,address},[`/arc/wallets/${address}/transfers`]:recorded.wallet.history,[`/arc/wallets/${address}/label`]:{label:''},
  [`/arc/addresses/${address}/projects`]:[],[`/arc/contracts/${address}`]:address===TOKEN?recorded.token.profile:{...recorded.contract.profile,contractAddress:address},'/arc/following':[],...extra});
export const followed=(address:string,extra:Record<string,unknown>={})=>[{chainId:5042,contractAddress:address,followedAt:'2026-12-01T00:00:00.000Z',deployerAddress:null,deploymentTransactionHash:null,deploymentBlock:null,deployedAt:null,unreadEvents:0,lastSeenBlock:null,latestActivityBlock:null,latestActivityTransactionHash:null,...extra}];
/** Every read of the page except the shared ones of the frame, without its query. */
export const pathsAsked=(calls:Call[],address:string)=>calls.map(call=>call.path.split('?')[0]).filter(path=>path.includes(address));
