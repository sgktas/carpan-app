import {useCallback,useEffect,useRef,useState} from 'react';
import {api} from '../api';
import {t} from '../i18n/index';
import type {LiveSnapshot} from '../chain-explorer';
import {mergeLive,nextHead,type LiveHistory} from '../live-history';
import {useVisiblePolling} from './useVisiblePolling';

const STEP_MS=250;
const still=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** One reader for the whole live screen. A failed refresh keeps the last good picture; a hidden or paused screen asks nothing. */
export function useLiveHistory():{history:LiveHistory|null;head:number|null;snapshot:LiveSnapshot|null;error:string;loading:boolean;paused:boolean;setPaused(next:boolean):void;reload():void}{
  const [history,setHistory]=useState<LiveHistory|null>(null),[snapshot,setSnapshot]=useState<LiveSnapshot|null>(null),[head,setHead]=useState<number|null>(null);
  const [error,setError]=useState(''),[loading,setLoading]=useState(true),[paused,setPaused]=useState(false);
  const busy=useRef(false),alive=useRef(true),moved=useRef(0);
  const load=useCallback(async()=>{
    if(busy.current)return;busy.current=true;
    try{
      const next=await api.liveSnapshot('5042');if(!alive.current)return;
      setHistory(old=>mergeLive(old,next));setSnapshot(next);setError('');
    }catch(e){if(alive.current)setError(e instanceof Error?e.message:t('Canlı zincir verisi alınamadı.'));}
    finally{busy.current=false;if(alive.current)setLoading(false);}
  },[]);
  useEffect(()=>{alive.current=true;void load();return()=>{alive.current=false;};},[load]);
  useVisiblePolling(()=>void load(),snapshot?.liveMs||5000,!paused);

  const latest=history?.blocks[0]?.number??null,given=snapshot?.stats?.average_block_time,blockMs=typeof given==='number'&&given>=100?given:500;
  useVisiblePolling(()=>{
    if(latest===null)return;
    const now=Date.now(),next=head===null||still()?latest:nextHead(head,latest,now-moved.current,blockMs);
    if(next===head){if(head===latest)moved.current=now;return;}
    moved.current=now;setHead(next);
  },STEP_MS,!paused&&latest!==null&&latest!==head);
  // The clock starts when there is something new to walk to.
  useEffect(()=>{moved.current=Date.now();setHead(old=>old??latest);},[latest]);
  return {history,head,snapshot,error,loading,paused,setPaused,reload:()=>void load()};
}
