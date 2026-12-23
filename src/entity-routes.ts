/** Addresses of the detail pages, and where the links of the older screens lead. */
const HASH=/^0x[0-9a-f]{64}$/i,ADDRESS=/^0x[0-9a-f]{40}$/i,BLOCK=/^(0|[1-9]\d{0,15})$/;
export const isHash=(value:string)=>HASH.test(value),isAddress=(value:string)=>ADDRESS.test(value),isBlock=(value:string)=>BLOCK.test(value)||HASH.test(value);
const withQuery=(path:string,values:Record<string,string|undefined|null|false>,fragment='')=>{const query=new URLSearchParams(Object.entries(values).filter((entry):entry is [string,string]=>!!entry[1])).toString();return path+(query?`?${query}`:'')+fragment;};

export const txUrl=(hash:string,{wallet,tab}:{/** The wallet under review: opens its payment analysis. */wallet?:string|null;tab?:string}={})=>withQuery(`/arc/tx/${hash.toLowerCase()}`,{wallet:wallet?.toLowerCase(),tab});
export const blockUrl=(block:number|string,tab?:string)=>withQuery(`/arc/blocks/${String(block).toLowerCase()}`,{tab});
export const addressUrl=(address:string,{tab,token,label}:{tab?:string;/** Shows only this token's transfers. */token?:string;/** Opens the naming form. */label?:boolean}={})=>withQuery(`/arc/addresses/${address.toLowerCase()}`,{tab,token:token?.toLowerCase(),module:label&&'labels'});
/** Only Arc has pages of its own; a transaction on another network opens in the explorer. */
export const networkTxUrl=(chain:string,hash:string,wallet?:string)=>chain==='5042'?txUrl(hash,{wallet}):`/arc?view=explorer&chain=${encodeURIComponent(chain)}&hash=${encodeURIComponent(hash)}${wallet?`&address=${wallet}`:''}&data=tx`;
/** A single NFT still opens in the older screen. */
export const nftUrl=(token:string,id:string)=>`/arc?view=explorer&chain=5042&token=${token}&tokenId=${id}&data=nft`;

const TX_TABS:Record<string,string>={txTransfers:'transfers',txInternals:'internals',txLogs:'events',txState:'state',txTrace:'trace'};
const TOKEN_TABS:Record<string,string>={transfers:'transfers',holders:'holders',tokenInstances:'instances'};
/** On a token's page `transfers` is everyone's; what the address itself moved is `held` there, and wallets and contracts know both. */
const ADDRESS_TABS:Record<string,string>={transfers:'held',transactions:'transactions',balances:'assets',nfts:'nfts',nftCollections:'nfts',internals:'internals',logs:'events',contract:'code',audits:'code'};
const ONE_NFT=['nft','nftHolders','nftTransfers','nftCounters'];

/** Where an old explorer link for Arc belongs now; null = the older screen still answers it. */
export function explorerRedirect(params:URLSearchParams,fragment:string):string|null{
  const get=(name:string)=>params.get(name)||'',data=get('data'),chain=get('chain')||'5042';
  if(params.get('view')!=='explorer'||chain!=='5042'||get('q')||get('tokenId')||ONE_NFT.includes(data))return null;
  const hash=get('hash'),block=get('block'),token=get('token'),address=get('address'),lang=get('lang');
  if([hash&&!HASH.test(hash),block&&!isBlock(block),token&&!ADDRESS.test(token),address&&!ADDRESS.test(address)].some(Boolean))return null;
  if(hash)return withQuery(txUrl(hash),{wallet:address.toLowerCase(),tab:TX_TABS[data],lang},fragment);
  if(block)return withQuery(blockUrl(block),{tab:data==='blockInternals'&&'internals',lang},fragment);
  if(token)return withQuery(addressUrl(token),{tab:TOKEN_TABS[data],lang},fragment);
  if(address)return withQuery(addressUrl(address),{tab:/^ERC-(721|1155)$/.test(get('type'))?'nfts':ADDRESS_TABS[data],lang},fragment);
  return null;
}
export const contractRedirect=(address:string,search:string,fragment:string)=>addressUrl(address)+search+fragment;
/** `?tx=` used to open a transaction inside the address page. */
export function addressTransactionRedirect(address:string,search:string,fragment:string):string|null{
  const params=new URLSearchParams(search),hash=params.get('tx')||'';
  return HASH.test(hash)?withQuery(txUrl(hash),{wallet:address.toLowerCase(),lang:params.get('lang')},fragment):null;
}
