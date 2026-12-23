import {useCallback,useEffect,useState} from 'react';
import {api} from '../../../api';
import type {Day} from '../../../live-panels';
import {useVisiblePolling} from '../../../hooks/useVisiblePolling';

export type {Day};
/** Transactions of each day, oldest first. Null until the first answer; the last good answer stays when a refresh fails. */
export function useDailyTransactions():{days:Day[]|null;failed:boolean}{
  const [days,setDays]=useState<Day[]|null>(null),[failed,setFailed]=useState(false);
  const load=useCallback(()=>{
    api.explorerData('5042',{kind:'txChart'}).then(({items})=>{
      setDays(items.flatMap(({data})=>{const value=Number(data.transactions_count??data.transaction_count);return typeof data.date==='string'&&Number.isFinite(value)?[{date:data.date.slice(0,10),value}]:[];}).sort((a,b)=>a.date.localeCompare(b.date)));setFailed(false);
    }).catch(()=>setFailed(true));
  },[]);
  useEffect(load,[load]);
  useVisiblePolling(load,600_000);
  return {days,failed};
}
