import {useEffect,useMemo,useState} from 'react';
import {toast} from 'sonner';
import {api} from '../../../api';
import {useAuth} from '../../../hooks/useAuth';
import {t} from '../../../i18n/index';
import type {Watching} from './AddressActions';

/** The addresses the signed-in reader already watches, and the switch for one of them. */
export function useWatching():Watching{
  const {user}=useAuth(),id=user?.id,[addresses,setAddresses]=useState<Set<string>>(new Set()),[busy,setBusy]=useState(false);
  useEffect(()=>{
    setAddresses(new Set());if(!id)return;
    let alive=true;
    // Without the list the button still adds: following an address twice changes nothing.
    api.arcFollowing().then(items=>{if(alive)setAddresses(old=>new Set([...old,...items.map(item=>item.contractAddress.toLowerCase())]));}).catch(()=>{});
    return()=>{alive=false;};
  },[id]);
  return useMemo(()=>({addresses,busy,toggle:address=>{
    const watched=addresses.has(address);setBusy(true);
    (watched?api.unfollowArcContract(address):api.followArcContract(address)).then(()=>{
      setAddresses(old=>{const next=new Set(old);if(watched)next.delete(address);else next.add(address);return next;});
      toast.success(watched?t('Takip listesinden çıkarıldı'):t('Takip listesine eklendi'));
    }).catch(error=>{toast.error(error instanceof Error?error.message:t('Takip kaydedilemedi.'));}).finally(()=>setBusy(false));
  }}),[addresses,busy]);
}
