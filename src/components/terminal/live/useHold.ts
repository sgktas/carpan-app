import {useRef,useState,type FocusEvent,type PointerEvent} from 'react';

/** A moving list is hard to read and to press. While the mouse rests on it, or the keyboard is inside it, the list keeps the value it had. */
export function useHold<T>(value:T,also=false){
  const [pointer,setPointer]=useState(false),[keyboard,setKeyboard]=useState(false),[,refresh]=useState(0);
  const kept=useRef(value),held=pointer||keyboard||also;
  if(!held)kept.current=value;
  return {shown:kept.current,held,release:()=>{kept.current=value;refresh(n=>n+1);},area:{
    onPointerEnter:(event:PointerEvent)=>{if(event.pointerType==='mouse')setPointer(true);},
    onPointerLeave:()=>setPointer(false),
    onFocus:(event:FocusEvent)=>setKeyboard((event.target as HTMLElement).matches(':focus-visible')),
    onBlur:(event:FocusEvent)=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setKeyboard(false);},
  }};
}
