import {useCallback,useEffect,useRef,useState} from 'react';
import {api} from '../../../api';
import type {LiveTx} from '../../../chain-explorer';
import {useVisiblePolling} from '../../../hooks/useVisiblePolling';
import type {RecordPage} from '../../../tx-filter';

const POLL_MS=5000,FAILED_POLL_MS=30_000,TYPING_MS=250,TRUST_MS=30_000;
type Held={query:string;page:RecordPage|null;items:LiveTx[];next:string|null;at:number;failed:boolean;older:'idle'|'loading'|'failed'};
/** New rows go on top of what is already read. When they no longer touch it, the older pages go, because rows between them would be missing. */
function joined(old:Held|null,page:RecordPage,query:string):Held{
  const last=page.items.at(-1)?.hash,at=old&&page.next?old.items.findIndex(tx=>tx.hash===last):-1;
  const rest=at>=0?old!.items.slice(at+1):[];
  return {query,page,items:[...page.items,...rest],next:rest.length?old!.next:page.next,at:Date.now(),failed:false,older:old?.older||'idle'};
}

/** Reads our own record of the last 24 hours. `query` null = nothing is asked. */
export function useRecord(query:string|null,paused:boolean){
  const [held,setHeld]=useState<Held|null>(null),current=useRef(query),busy=useRef<string|null>(null),alive=useRef(true);current.current=query;
  const load=useCallback(async()=>{
    const asked=current.current;if(asked===null||busy.current===asked)return;busy.current=asked;
    const mine=()=>alive.current&&current.current===asked;
    try{const page=await api.arcTransactions(asked);if(mine())setHeld(old=>joined(old?.query===asked?old:null,page,asked));}
    // One lost answer does not take away a list that is seconds old.
    catch{if(mine())setHeld(old=>old?.query===asked?{...old,failed:old.failed||Date.now()-old.at>TRUST_MS}:{query:asked,page:null,items:[],next:null,at:0,failed:true,older:'idle'});}
    finally{if(busy.current===asked)busy.current=null;}
  },[]);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  const first=useRef(true);
  useEffect(()=>{if(query===null){first.current=true;return;}const timer=setTimeout(()=>void load(),first.current?0:TYPING_MS);first.current=false;return()=>clearTimeout(timer);},[query,load]);
  const own=held&&held.query===query?held:null;
  useVisiblePolling(()=>void load(),own?.failed?FAILED_POLL_MS:POLL_MS,query!==null&&!paused);
  const older=async()=>{
    if(!own?.next||own.older==='loading')return;const {next,query:asked}=own,set=(change:(old:Held)=>Held)=>{if(alive.current)setHeld(old=>old?.query===asked?change(old):old);};
    set(old=>({...old,older:'loading'}));
    try{const page=await api.arcTransactions([asked,`before=${next}`].filter(Boolean).join('&'));set(old=>old.next===next?{...old,items:[...old.items,...page.items],next:page.next,older:'idle'}:{...old,older:'idle'});}
    catch{set(old=>({...old,older:'failed'}));}
  };
  return {page:own?.page??null,items:own?.items??[],more:!!own?.next,failed:!!own?.failed,older:own?.older||'idle' as const,readOlder:()=>void older(),retry:()=>void load()};
}
