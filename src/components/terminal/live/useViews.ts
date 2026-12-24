import {useCallback,useEffect,useRef,useState} from 'react';
import {toast} from 'sonner';
import {ApiError,api} from '../../../api';
import {useAuth} from '../../../hooks/useAuth';
import {t} from '../../../i18n/index';
import {READY_VIEWS,type SavedView} from '../../../saved-views';

/** What the server says about the request is worth reading; an outage is only an outage. */
const tell=(error:unknown,otherwise:string)=>{toast.error(error instanceof ApiError&&error.status<500?error.message:otherwise);};
export type Views=ReturnType<typeof useViews>;
/** The ready views and the account's own. A guest has none of their own and nothing is asked for them. */
export function useViews(query:string){
  const {user,loading}=useAuth(),id=user?.id??null,[held,setHeld]=useState<{id:string;own:SavedView[]|null}|null>(null),current=useRef(id);current.current=id;
  // Every answer is kept with the account it was asked for, so the next account never sees it.
  const mine=held&&held.id===id?held:null,own=mine?.own||[];
  const load=useCallback(async()=>{
    if(!id)return;
    try{const views=await api.arcViews();if(current.current===id)setHeld({id,own:views});}
    catch{if(current.current===id)setHeld(old=>old?.id===id&&old.own?old:{id,own:null});}
  },[id]);
  useEffect(()=>{void load();},[load]);
  const change=(next:(own:SavedView[])=>SavedView[])=>setHeld(old=>old?.id===id&&old.own?{...old,own:next(old.own)}:old);
  const all=[...READY_VIEWS.map(({id,label,filter})=>({id:id as string,name:t(label),filter:filter as string,ready:true})),...own.map(view=>({...view,ready:false}))];
  return {all,/** The view that the filter equals. */now:all.find(view=>view.filter===query)||null,count:own.length,
    state:loading?'waiting' as const:!id?'guest' as const:!mine?'waiting' as const:mine.own?'ready' as const:'failed' as const,retry:()=>void load(),
    save:async(name:string):Promise<boolean>=>{
      try{const view=await api.saveArcView(name,query);change(own=>[...own,view]);toast.success(t('Görünüm kaydedildi'));return true;}
      // Another tab was faster: its views explain the refusal.
      catch(error){tell(error,t('Görünüm kaydedilemedi. Yeniden dene.'));if(error instanceof ApiError&&error.status===409)await load();return false;}
    },
    remove:async(view:string):Promise<boolean>=>{
      try{await api.deleteArcView(view);change(own=>own.filter(item=>item.id!==view));toast.success(t('Görünüm silindi'));return true;}
      catch(error){tell(error,t('Görünüm silinemedi. Yeniden dene.'));return false;}
    }};
}
