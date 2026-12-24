import {useEffect,useRef,useState} from 'react';
import {useAccount} from 'wagmi';
import {api} from '../../../api';
import type {WalletHistory,WalletVisit} from '../../../arc-wallet';
import {useAuth} from '../../../hooks/useAuth';
import {readLook,saveLook} from '../../../look-address';
import {chooseWallet} from '../../../wallet-page';
import type {Read} from '../entity/reads';

const PATIENCE_MS=3000;
/** Which wallet the page is about. Nothing is chosen, and so nothing is paid for, until the account is known and the browser's wallet had its moment to come back. */
export function useWallet(){
  const {user,loading,authError,refresh}=useAuth(),{address,status}=useAccount(),[settled,setSettled]=useState(false),[remembered,setRemembered]=useState(readLook),[browser,setBrowser]=useState(false);
  useEffect(()=>{
    if(settled)return;
    if(status==='connected'||status==='disconnected'){setSettled(true);return;}
    const timer=setTimeout(()=>setSettled(true),PATIENCE_MS);return()=>clearTimeout(timer);
  },[settled,status]);
  const linked=user?.walletVerifiedAt?user.walletAddress:null,connected=address??null;
  const look=(next:string|null)=>{saveLook(next);setRemembered(next);};
  // An account that could not be read may well have a wallet: nothing else is shown, or paid for, in its place.
  return {waiting:loading||!linked&&!settled,unread:!!authError&&!user,retry:refresh,wallet:chooseWallet({linked,connected,remembered,browser}),user,look,setBrowser};
}

export type Visit={state:'none'|'waiting'|'failed'|'done';previous:WalletVisit['previous']};
/** Writes the account's look once a list has come, and tells what the look before had seen. Older pages are not another look. */
export function useVisit(address:string,userId:string|null,list:Pick<Read<WalletHistory>,'data'|'error'|'loading'>):Visit{
  const key=userId?`${userId}:${address}`:null,[held,setHeld]=useState<{key:string;failed:boolean;previous:WalletVisit['previous']}|null>(null);
  const came=!!list.data&&!list.loading&&!list.error,items=useRef(list.data?.items);items.current=list.data?.items;
  useEffect(()=>{
    if(!key||!came)return;
    let alive=true;const blocks=(items.current||[]).map(item=>item.block);
    api.arcWalletVisit(address,blocks.length?Math.max(...blocks):null).then(({previous})=>{if(alive)setHeld({key,failed:false,previous});},()=>{if(alive)setHeld(old=>old?.key===key&&!old.failed?old:{key,failed:true,previous:null});});
    return()=>{alive=false;};
  },[key,came,address]);
  const mine=held?.key===key?held:null;
  return !key?{state:'none',previous:null}:mine?{state:mine.failed?'failed':'done',previous:mine.previous}:{state:list.error&&!list.data?'failed':'waiting',previous:null};
}
