import {useRef,useState,type FocusEvent,type PointerEvent} from 'react';

type Options={also?:boolean;/** A touch holds too, until release(): only for a list that shows a button for it. */touch?:boolean;/** Never hold: the value belongs to a finished thing. */off?:boolean};
/** A moving list is hard to read and to press. While the mouse rests on it, or the keyboard is inside it, the list keeps the value it had. */
export function useHold<T>(value:T,{also=false,touch=false,off=false}:Options={}){
  const [pointer,setPointer]=useState(false),[keyboard,setKeyboard]=useState(false),[touched,setTouched]=useState(false),[,refresh]=useState(0);
  const kept=useRef(value),held=!off&&(pointer||keyboard||touched||also);
  if(!held)kept.current=value;
  return {shown:kept.current,held,release:()=>{kept.current=value;setTouched(false);/* A window that closes takes the focus along without a word. */setKeyboard(false);refresh(n=>n+1);},area:{
    onPointerEnter:(event:PointerEvent)=>{if(event.pointerType==='mouse')setPointer(true);},
    onPointerDown:(event:PointerEvent)=>{if(touch&&event.pointerType!=='mouse')setTouched(true);},
    onPointerLeave:()=>setPointer(false),
    onFocus:(event:FocusEvent)=>setKeyboard((event.target as HTMLElement).matches(':focus-visible')),
    onBlur:(event:FocusEvent)=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setKeyboard(false);},
  }};
}
