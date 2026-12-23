import {useCallback,useMemo,useRef,useState} from 'react';
import {api} from '../../../api';
import {t} from '../../../i18n/index';
import type {LiveSnapshot,LiveTx} from '../../../chain-explorer';
import {toLiveTx,type LiveBlock,type LiveHistory} from '../../../live-history';

const PAGES=4;
export type PickedBlock={block:LiveBlock;txs:LiveTx[];loading:boolean;error:string;pick(block:LiveBlock|null):void;retry():void};
/** The block the reader chose. It is kept here, so it stays on the screen after the live history has let it go.
 *  Transactions the live answers did not bring are asked for once. */
export function useBlockTransactions(history:LiveHistory|null,snapshot:LiveSnapshot|null):Omit<PickedBlock,'block'>&{block:LiveBlock|null;names:Record<string,string>}{
  const [block,setBlock]=useState<LiveBlock|null>(null),[kept,setKept]=useState<LiveTx[]>([]),[loading,setLoading]=useState(false),[error,setError]=useState(''),[known,setKnown]=useState<Record<string,string>>({});
  const turn=useRef(0);
  const load=useCallback(async(target:LiveBlock)=>{
    const mine=++turn.current;setLoading(true);setError('');
    try{
      const rows:LiveTx[]=[];let cursor:string|null=null;
      for(let page=0;page<PAGES;page++){
        const answer:Awaited<ReturnType<typeof api.explorerData>>=await api.explorerData('5042',{kind:'blockTransactions',block:String(target.number),...(cursor?{cursor}:{})});
        rows.push(...answer.items.flatMap(row=>toLiveTx(row,history||{movements:{},covered:[]},snapshot?.methods||{})||[]));
        cursor=answer.nextCursor;if(!cursor)break;
      }
      if(mine===turn.current)setKept(rows);
    }catch(e){if(mine===turn.current)setError(e instanceof Error?e.message:t('Bloğun işlemleri alınamadı.'));}
    finally{if(mine===turn.current)setLoading(false);}
  },[history,snapshot]);
  const pick=(next:LiveBlock|null)=>{
    turn.current++;setBlock(next);setKnown(history?.names||{});setError('');setLoading(false);
    const known=next?history?.txs.filter(tx=>tx.block===next.number)||[]:[];
    setKept(known);if(next&&known.length<next.count)void load(next);
  };
  // What the live answers learn later about these transactions still counts.
  const txs=useMemo(()=>{
    if(!block)return [];
    const all=new Map(kept.map(tx=>[tx.hash,tx]));
    for(const tx of history?.txs||[])if(tx.block===block.number)all.set(tx.hash,tx);
    return [...all.values()].sort((a,b)=>(b.position??0)-(a.position??0));
  },[block,kept,history]);
  const names=useMemo(()=>({...known,...history?.names}),[known,history]);
  return {block,names,txs,loading,error,pick,retry:()=>{if(block)void load(block);}};
}
