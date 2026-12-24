import {useMemo,useRef} from 'react';
import {useLocation,useNavigate} from 'react-router-dom';
import {useAccount} from 'wagmi';
import type {LiveTx} from '../../../chain-explorer';
import {partyNames} from '../../../entity-data';
import {useAuth} from '../../../hooks/useAuth';
import {matchesSearch} from '../../../live-search';
import {describeTransaction} from '../../../tx-sentence';
import {EMPTY_FILTER,FILTER_KEYS,KIND_GROUPS,filterFrom,filterQuery,isActive,matchesFilter,tidyFilter,type Coverage,type Filter,type KindGroup} from '../../../tx-filter';
import {useRecord} from './useRecord';

/** The filter lives in the address of the page, so a link opens the same list. Another view of the Terminal has its own parts there; they are left alone. */
function useFilterLink(){
  const {pathname,search,hash}=useLocation(),navigate=useNavigate();
  const filter=useMemo(()=>{const params=new URLSearchParams(search);return params.get('view')?EMPTY_FILTER:filterFrom(params);},[search]);
  const pathOf=(next:Filter)=>{const rest=new URLSearchParams(search);for(const key of [...FILTER_KEYS,'view'])rest.delete(key);const text=[rest.toString(),filterQuery(next)].filter(Boolean).join('&');return `${pathname}${text&&`?${text}`}`;};
  return {filter,pathOf,set:(next:Filter)=>navigate(pathOf(tidyFilter(next))+hash,{replace:true})};
}
/** What stands between the reader and their own list. */
export type Need='account'|'wallet'|null;

type Options={live:LiveTx[];names:Record<string,string>;query:string;watched:ReadonlySet<string>;paused:boolean;/** False while one block or another tab is shown. */shown:boolean;/** The panel shows counts even before anything is chosen. */open:boolean};
export type Filtering=ReturnType<typeof useFilter>;
/** The live list, narrowed: from our record of the last 24 hours, and only when that cannot be read, from the transactions on screen. */
export function useFilter({live,names,query,watched,paused,shown,open}:Options){
  const {filter,set,pathOf}=useFilterLink(),{user}=useAuth(),{address}=useAccount(),active=isActive(filter),text=query.trim();
  const own=(user?.walletVerifiedAt&&user.walletAddress||address||'').toLowerCase()||null;
  const needOf=(who:string):Need=>who==='watch'?user?null:'account':who==='me'&&!own?user?'wallet':'account':null,need=needOf(filter.who);
  // Rows of the record outlive the live screen, so names seen once are kept.
  const seen=useRef<Record<string,string>>(partyNames([]));for(const [who,name] of Object.entries(names))seen.current[who]=name;
  const known=seen.current,named=text?Object.keys(known).filter(who=>known[who].toLowerCase().includes(text.toLowerCase())).sort().slice(0,50):[];
  const resolved=filter.who==='me'&&own?{...filter,who:own}:filter;
  // The list of watched addresses is the account's own; its size asks again when it changes.
  const asked=[filterQuery(resolved),text&&`q=${encodeURIComponent(text.slice(0,100))}`,named.length&&`names=${named.join(',')}`].filter(Boolean).join('&');
  const {page,items,more,failed,older,readOlder,retry}=useRecord(shown&&!need&&(active||open)?asked:null,paused);
  const kindOf=(tx:LiveTx)=>{const {kind}=describeTransaction(tx);return KIND_GROUPS.find(group=>(group.kinds as readonly string[]).includes(kind))!.id;};
  const fits=(tx:LiveTx)=>matchesFilter(tx,resolved,filter.who==='watch'?watched:null)&&matchesSearch(tx,known,text);
  const result=useMemo(()=>{
    if(page&&!failed){
      // The record follows a few seconds behind; what is newer comes from the screen.
      const newer=live.filter(tx=>tx.block>page.coverage.to),fresh=newer.filter(fits);
      return {source:'record' as const,rows:fresh.length?[...fresh,...items]:items,matched:page.matched+fresh.length,total:page.total+newer.length,kinds:page.kinds,coverage:page.coverage as Coverage|null};
    }
    const kinds:Partial<Record<KindGroup,number>>={};for(const tx of live){const kind=kindOf(tx);kinds[kind]=(kinds[kind]||0)+1;}
    const rows=live.filter(fits);return {source:failed?'screen' as const:'waiting' as const,rows,matched:rows.length,total:live.length,kinds,coverage:null};
  },[page,failed,items,live,asked,watched]);
  return {...result,filter,set,active,need,needOf,names:known,more:result.source==='record'&&more,older,readOlder,retry,link:()=>`${window.location.origin}/arc?${filterQuery(filter)}`,pathOf};
}
