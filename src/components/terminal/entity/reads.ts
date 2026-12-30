import {createContext,useCallback,useContext,useEffect,useMemo,useRef,useState} from 'react';
import {api,ApiError} from '../../../api';
import type {ExplorerQuery,ExplorerResult} from '../../../chain-explorer';

/** What one open page has read. A section that is opened again is not asked again; "Yenile" empties it. */
type Kept={value:Promise<unknown>;data?:unknown};
type Memory={kept:Map<string,Kept>;round:number;refresh():void};
export const PageMemory=createContext<Memory>({kept:new Map(),round:0,refresh(){}});
export function usePageMemory():Memory{
  const [state,setState]=useState(()=>({kept:new Map<string,Kept>(),round:0}));
  const refresh=useCallback(()=>setState(old=>({kept:new Map(),round:old.round+1})),[]);
  return useMemo(()=>({...state,refresh}),[state,refresh]);
}
export const useContextRefresh=()=>useContext(PageMemory).refresh;
export const asApiError=(error:unknown):ApiError=>error instanceof ApiError?error:new ApiError(error instanceof Error?error.message:'',0);

export type Read<T>={data:T|null;error:ApiError|null;loading:boolean;retry():void};
type Held<T>={key:string;data:T|null;error:ApiError|null;loading:boolean};
/** Reads once per key. Data of another key is never returned, and an answer that comes after the key changed is dropped. A failed refresh keeps what was on the screen. */
function useKept<T>(key:string|null,load:()=>Promise<T>):Read<T>&{put(value:T):void}{
  const {kept,round}=useContext(PageMemory),[again,setAgain]=useState(0),[held,setHeld]=useState<Held<T>|null>(null),latest=useRef(load);
  latest.current=load;
  useEffect(()=>{
    if(!key)return;
    let entry=kept.get(key);
    if(!entry){const fresh:Kept={value:latest.current()};entry=fresh;kept.set(key,fresh);fresh.value.then(data=>{fresh.data=data;},()=>{if(kept.get(key)===fresh)kept.delete(key);});}
    let alive=true;
    setHeld(old=>({key,data:entry.data!==undefined?entry.data as T:old?.key===key?old.data:null,/* Old data stays old until the new answer is there. */error:entry.data===undefined&&old?.key===key&&old.data!==null?old.error:null,loading:entry.data===undefined}));
    // What was put in its place meanwhile is newer than this answer.
    entry.value.then(data=>{if(alive)setHeld({key,data:(kept.get(key)?.data??data) as T,error:null,loading:false});},error=>{if(alive)setHeld(old=>({key,data:old?.key===key?old.data:null,error:asApiError(error),loading:false}));});
    return()=>{alive=false;};
  },[key,kept,round,again]);
  // Rows added below an old list are kept as an answer; asking again must not take them for a new one.
  const retry=useCallback(()=>{if(key)kept.delete(key);setAgain(count=>count+1);},[key,kept]);
  const put=useCallback((data:T)=>{if(!key)return;kept.set(key,{value:Promise.resolve(data),data});setHeld(old=>old?.key===key?{...old,data}:old);},[key,kept]);
  const known=held?.key===key?held:null,saved=key?kept.get(key)?.data as T|undefined:undefined;
  return {data:known?.data??saved??null,error:known?.error??null,loading:known?known.loading:!!key&&saved===undefined,retry,put};
}
/** Our own reads of an address use the stored explorer record; asked before that record is there, they would pay for it a second time. */
export function useAfterAddress(address:string){
  const {kept}=useContext(PageMemory);
  return <T,>(load:()=>Promise<T>)=>()=>Promise.resolve().then(()=>kept.get(JSON.stringify({kind:'address',address}))?.value).then(load,load);
}
export const useRead=<T,>(key:string|null,load:()=>Promise<T>):Read<T>&{put(value:T):void}=>useKept(key,load);
export const useData=(query:ExplorerQuery|null):Read<ExplorerResult>=>useKept(query?JSON.stringify(query):null,()=>api.explorerData('5042',query!));

/** Seconds between the looks for a record its source may not know yet. Few, because every look is paid. */
const LOOKS=[4,8,15,25];
/** Asks again by itself while a record is missing, for about a minute and only in a tab that is seen. */
export function useComing(key:string,{data,error,loading,retry}:Read<unknown>):{coming:boolean;/** Looks for another minute. */again():void}{
  const [step,setStep]=useState({key,count:0}),count=step.key===key?step.count:0,missing=data===null&&error?.status===404,coming=missing&&count<LOOKS.length;
  useEffect(()=>{
    if(!coming)return;
    const look=()=>{if(document.hidden)return;stop();setStep({key,count:count+1});retry();},timer=setTimeout(()=>{document.addEventListener('visibilitychange',look);look();},LOOKS[count]*1000);
    const stop=()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',look);};
    return stop;
  },[coming,count,key,retry]);
  return {coming:coming||loading&&count>0,again:()=>{setStep({key,count:0});retry();}};
}

type Page={items:{id:string}[];nextCursor:string|null;fetchedAt:string;methods?:Record<string,string>;source?:string;skipped?:number};
/** The rows already on the screen stay, in their order; a row that comes twice is shown once. One stored part makes the whole list stored. */
export function joinPages<P extends Page>(old:P,next:P):P{
  const seen=new Set(old.items.map(item=>item.id));
  return {...next,...(isStored(old.source)?{source:old.source}:{}),...(next.skipped===undefined?{}:{skipped:(old.skipped||0)+next.skipped}),items:[...old.items,...next.items.filter(item=>!seen.has(item.id))],methods:{...old.methods,...next.methods},fetchedAt:old.fetchedAt<next.fetchedAt?old.fetchedAt:next.fetchedAt};
}
export type Pages<P>=Read<P>&{busy:boolean;moreError:ApiError|null;/** The page mark is no longer valid (it lasts an hour, or until the server restarts): read again from the start. */expired:boolean;more():void;restart():void};
export function usePages<P extends Page>(key:string|null,load:(cursor:string)=>Promise<P>):Pages<P>{
  type Step={key:string|null;round:number;busy:boolean;error:ApiError|null};
  const {kept,round}=useContext(PageMemory),read=useKept<P>(key,()=>load('')),[step,setStep]=useState<Step>({key,round,busy:false,error:null}),mine=step.key===key&&step.round===round?step:null;
  const {data,put,retry}=read,shown=useRef({key,data});
  shown.current={key,data};
  const more=()=>{
    if(!key||!data?.nextCursor||mine?.busy||read.loading)return;
    const end=(error:ApiError|null)=>setStep(old=>old.key===key&&old.round===round?{...old,busy:false,error}:old);
    setStep({key,round,busy:true,error:null});
    // The reader may be at another filter by now; the rows still belong to this one.
    load(data.nextCursor).then(next=>{if((shown.current.key===key?shown.current.data:kept.get(key)?.data)===data)put(joinPages(data,next));end(null);},error=>end(asApiError(error)));
  };
  return {...read,busy:!!mine?.busy,moreError:mine?.error??null,expired:mine?.error?.status===400,more,restart:()=>{setStep({key,round,busy:false,error:null});retry();}};
}
export const useRows=(query:ExplorerQuery|null):Pages<ExplorerResult>=>usePages(query?JSON.stringify(query):null,cursor=>api.explorerData('5042',{...query!,...(cursor?{cursor}:{})}));

/** Every page of a list, up to a limit; `whole` tells whether the end was reached. */
export async function readAll(query:ExplorerQuery,most:number,load:typeof api.explorerData=api.explorerData):Promise<{items:ExplorerResult['items'];whole:boolean}>{
  const items:ExplorerResult['items']=[];let cursor='';
  for(let page=0;page<most;page++){
    const answer=await load('5042',{...query,...(cursor?{cursor}:{})});items.push(...answer.items);cursor=answer.nextCursor||'';
    if(!cursor)return {items,whole:true};
  }
  return {items,whole:false};
}
/** The server marks an answer it had to take from storage. */
export const isStored=(source:string|undefined)=>!!source?.includes('kayıtlı veri');
