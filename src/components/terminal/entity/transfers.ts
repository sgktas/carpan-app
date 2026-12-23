import {useContext,useEffect,useState} from 'react';
import {useSearchParams} from 'react-router-dom';
import {api} from '../../../api';
import {ARC_USDC,DEFAULT_WALLET_FILTERS,type WalletFilters,type WalletHistory,type WalletTransfer} from '../../../arc-wallet';
import type {ExplorerResult} from '../../../chain-explorer';
import {historyMovement,tokenOf} from '../../../entity-data';
import {isAddress} from '../../../entity-routes';
import {shortAddress,tokenLabel} from '../../../tx-sentence';
import {tokenChoices,type TokenChoice} from '../AddressTools';
import {PageMemory,usePages,type Pages} from './reads';

/** Token transfers of one address, with the filters the server knows. */
export const NO_FILTER:WalletFilters={...DEFAULT_WALLET_FILTERS,token:'all'};
export const isOpen=(filters:WalletFilters)=>(Object.keys(NO_FILTER) as (keyof WalletFilters)[]).every(key=>filters[key]===NO_FILTER[key]);
export const assetsQuery=(address:string)=>({kind:'balances',address,type:'ERC-20'}) as const;

/** `null` = nothing to read. A stored answer says so in its source, as the explorer's answers do. */
export const useTransfers=(address:string,filters:WalletFilters|null):Pages<WalletHistory>=>usePages<WalletHistory>(filters?`history:${address}:${JSON.stringify(filters)}`:null,async cursor=>{
  const answer=await api.arcWalletHistory(address,filters!,cursor);
  return answer.stale?{...answer,source:`${answer.source||'Arc'} · kayıtlı veri`}:answer;
});
/** The filters live with the page, so another section does not lose them. `?token=` sets the token. */
export function useTransferFilters(){
  const [params]=useSearchParams(),given=params.get('token')||'',asked=isAddress(given)?given.toLowerCase():'',[filters,setFilters]=useState<WalletFilters>({...NO_FILTER,token:asked||'all'});
  useEffect(()=>{if(asked)setFilters(old=>old.token===asked?old:{...NO_FILTER,token:asked});},[asked]);
  return {asked,filters,setFilters};
}
/** USDC, the tokens that moved, those of an assets list that was read, and the one that is filtered. */
export function useTokenChoices(address:string,items:WalletTransfer[],chosen:string):TokenChoice[]{
  const {kept}=useContext(PageMemory),assets=kept.get(JSON.stringify(assetsQuery(address)))?.data as ExplorerResult|undefined;
  const choices=tokenChoices(items.map(historyMovement)),add=(token:string,label:string)=>{if(!choices.some(item=>item.token===token))choices.push({token,label});};
  for(const row of assets?.items||[]){const token=tokenOf(row.data.token);if(token&&token.decimals!==null)add(token.token,tokenLabel(token));}
  if(chosen!=='all'&&chosen!==ARC_USDC)add(chosen,shortAddress(chosen));
  return choices;
}
