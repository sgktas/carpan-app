import {useEffect,useMemo,useState} from 'react';
import {toast} from 'sonner';
import {api} from '../../../api';
import {useAuth} from '../../../hooks/useAuth';
import {t} from '../../../i18n/index';
import type {Watching} from '../AddressTools';

type News={unread:number;lastSeen:number|null;latest:number|null};
const NOTHING:News={unread:0,lastSeen:null,latest:null};
/** The addresses the signed-in reader already watches, and the switch for one of them. */
export function useWatching():Watching{
  const {user}=useAuth(),id=user?.id,[watched,setWatched]=useState<Map<string,News>>(new Map()),[busy,setBusy]=useState(false);
  useEffect(()=>{
    setWatched(new Map());if(!id)return;
    let alive=true;
    // Without the list the button still adds: following an address twice changes nothing.
    api.arcFollowing().then(items=>{if(alive)setWatched(old=>new Map([...old,...items.map(item=>[item.contractAddress.toLowerCase(),{unread:item.unreadEvents||0,lastSeen:item.lastSeenBlock??null,latest:item.latestActivityBlock??null}] as const)]));}).catch(()=>{});
    return()=>{alive=false;};
  },[id]);
  return useMemo(()=>({addresses:new Set(watched.keys()),busy,news:address=>watched.get(address)||null,toggle:address=>{
    const had=watched.has(address);setBusy(true);
    (had?api.unfollowArcContract(address):api.followArcContract(address)).then(()=>{
      setWatched(old=>{const next=new Map(old);if(had)next.delete(address);else next.set(address,NOTHING);return next;});
      toast.success(had?t('Takip listesinden çıkarıldı'):t('Takip listesine eklendi'));
    }).catch(error=>{toast.error(error instanceof Error?error.message:t('Takip kaydedilemedi.'));}).finally(()=>setBusy(false));
  },markSeen:address=>{
    api.markArcActivitySeen(address).then(()=>setWatched(old=>{const own=old.get(address);return own?new Map(old).set(address,{...own,unread:0,lastSeen:own.latest??own.lastSeen}):old;}))
      .catch(()=>{toast.error(t('Olaylar güncellenemedi.'));});
  }}),[watched,busy]);
}
