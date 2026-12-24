import {useEffect,useRef,type ReactNode} from 'react';
import {t} from '../../../i18n/index';
import {EMPTY_FILTER,filterFrom,type Filter} from '../../../tx-filter';
import {Chip} from './FilterPanel';
import type {Views} from './useViews';

/** The whole stream, the ready views and the reader's own, one press each. `land` counts the times the pressed button should take the focus, because what had it is gone. */
export function ViewBar({views,everything,shown,land,onChoose,children}:{views:Views;/** No filter is set. */everything:boolean;/** False while one block is shown: then no view describes the list. */shown:boolean;land:number;onChoose(filter:Filter):void;children:ReactNode}){
  const box=useRef<HTMLDivElement>(null),now=shown?everything?'all':views.now?.id??null:null,own=views.all.filter(view=>!view.ready);
  const pressed=()=>box.current?.querySelector<HTMLElement>('[aria-pressed=true]');
  // The row moves inside itself only, and only when the pressed button is out of sight. Its size is watched, because the font arrives later and a phone turns.
  useEffect(()=>{
    const row=box.current,chip=pressed();if(!row||!chip)return;
    const show=()=>{
      const outer=row.getBoundingClientRect(),inner=chip.getBoundingClientRect();
      if(inner.left<outer.left||inner.right>outer.right)row.scrollLeft+=inner.left-outer.left-(inner.width>outer.width-60?0:30);
    };
    show();const sizes=new ResizeObserver(show);sizes.observe(row);sizes.observe(chip);return()=>sizes.disconnect();
  },[now]);
  useEffect(()=>{if(land)pressed()?.focus({preventScroll:true});},[land]);
  const chip=({id,name,filter}:Views['all'][number])=><Chip key={id} on={now===id} onPress={()=>onChoose(filterFrom(new URLSearchParams(filter)))}>{name}</Chip>;
  return <div className="tv-bar">
    <div ref={box} className="tv-row" role="group" aria-label={t('Görünümler')}>
      <Chip on={now==='all'} onPress={()=>onChoose(EMPTY_FILTER)}>{t('Hepsi')}</Chip>
      {views.all.filter(view=>view.ready).map(chip)}
      {own.length>0&&<><span className="tv-line" aria-hidden="true"/>{own.map(chip)}</>}
    </div>
    {children}
  </div>;
}
