import {DELAY_S,LATE_S,LIVE_S,LONG_DELAY_S,POLL_MS,RETRY_MS,WINDOW_S,type CityAnswer,type CityBuilding,type CityChange,type CityEvent,type Counted} from './contract';

export type Mode='live'|'late'|'recording';
/** `at` is the second of the newest data shown; null when there is none at all. */
export type FeedState={mode:Mode;at:number|null;buildings:readonly CityBuilding[];counted:Counted|null;changed:CityChange|null;/** How many seconds behind the network the city runs. */behind:number};
export type Taken={event:CityEvent;/** Seconds since its moment. */late:number};
export type Feed=ReturnType<typeof createFeed>;
export const modeOf=(answer:CityAnswer|null):Mode=>{const age=answer?.head?answer.age:null;return age===null?'recording':age<LIVE_S?'live':age<=LATE_S?'late':'recording';};

/** Nothing older than this is worth sending out: the server tells a minute and the city runs a third of it behind. */
const KEPT_S=WINDOW_S-DELAY_S,/** A newest block older than this leaves a gap of seconds before the next answer. */TIGHT_S=DELAY_S-POLL_MS/1000+3,FAILURES=3,SHORT_LOOK_MS=5000;
/** Transactions of one second share it evenly, in their own order. */
function moments(events:readonly CityEvent[]):{event:CityEvent;moment:number}[]{
  const size=new Map<number,number>(),used=new Map<number,number>();for(const {at} of events)size.set(at,(size.get(at)??0)+1);
  return events.map(event=>{const k=used.get(event.at)??0;used.set(event.at,k+1);return {event,moment:event.at+k/size.get(event.at)!};});
}

type Options={ask(open:boolean):Promise<CityAnswer>;recording():Promise<CityAnswer>;/** Milliseconds, monotonic. */now():number};
/** Live transactions at their real pace, about twenty seconds behind, or thirty-five where the record itself comes in groups; a labelled recording when there are none to tell. */
export function createFeed({ask,recording,now}:Options){
  let answer:CityAnswer|null=null,answered=0,failures=0,mode:Mode|null=null,asked=-Infinity,first=true,running=false,away=false,round=0,timer:ReturnType<typeof setTimeout>|undefined;
  // The server's second when `now()` was zero. The visitor's own calendar is never read.
  let zero=-Infinity,behind=DELAY_S,waiting:{event:CityEvent;moment:number}[]=[];const seen=new Map<string,number>();
  let tape:{answer:CityAnswer;list:{event:CityEvent;moment:number}[];/** Seconds. */length:number}|null=null,began=0,played=0;
  const listeners:((state:FeedState)=>void)[]=[],server=()=>zero+now()/1000,place=()=>WINDOW_S+(now()-began)/1000;

  function read(said:CityAnswer){
    if(!said.head||said.age===null)return;
    // An answer travels for a while, so the largest estimate is the best one. A server clock that was set back starts afresh.
    const estimate=said.head.at+said.age-now()/1000;zero=estimate<zero-15?estimate:Math.max(zero,estimate);
    // Once is enough: the traffic waits a moment and then runs evenly, instead of leaping with every answer.
    if(said.age>TIGHT_S&&said.age<LIVE_S)behind=LONG_DELAY_S;
    for(const item of moments(said.events))if(!seen.has(item.event.hash)){seen.set(item.event.hash,item.event.at);waiting.push(item);}
    waiting.sort((a,b)=>a.moment-b.moment);for(const [hash,at] of seen)if(at<said.head.at-5*WINDOW_S)seen.delete(hash);
  }
  async function load(){
    if(tape)return;const said=await recording(),start=said.events[0]?.at??0;
    tape={answer:said,list:moments(said.events).map(({event,moment})=>({event,moment:moment-start})),length:(said.events.at(-1)?.at??0)-start+1};
  }
  async function settle(turn:number){
    const next=failures>=FAILURES?'recording':modeOf(answer&&{...answer,age:answer.age===null?null:answer.age+(now()-answered)/1000});
    if(next==='recording'){await load().catch(()=>{/* Asked for again with the next answer. */});if(turn!==round)return;if(mode!=='recording'){began=now();played=place()-KEPT_S;waiting=[];}}
    mode=next;const known=answer?.buildings.length?answer:tape?.answer;
    const state:FeedState={mode,at:(next==='recording'?tape?.answer:answer)?.head?.at??null,buildings:known?.buildings??[],counted:known?.counted??null,changed:known?.changed??null,behind};for(const listen of listeners)listen(state);
  }
  async function poll(){
    clearTimeout(timer);const turn=++round,open=first;first=false;asked=now();let refused=false;
    try{const said=await ask(open);if(turn!==round)return;answer=said;answered=now();failures=0;read(said);}
    catch(error){if(turn!==round)return;failures++;refused=(error as {status?:number}|null)?.status===429;}
    await settle(turn);if(turn===round&&running&&!away)plan(refused||mode==='recording'?RETRY_MS:POLL_MS);
  }
  const plan=(after:number)=>{clearTimeout(timer);timer=setTimeout(()=>void poll(),Math.max(0,asked+after-now()));};

  return {
    start(){running=true;return poll();},
    /** The visitor opened the city later than the page: told at once. */
    open(){if(!running)return;first=true;void poll();},
    stop(){running=false;round++;clearTimeout(timer);},
    /** A tab that nobody sees asks nothing. */
    hidden(value:boolean){
      if(value===away)return;away=value;if(!running)return;clearTimeout(timer);if(!value){if(now()-asked>=SHORT_LOOK_MS)void poll();else plan(mode==='recording'?RETRY_MS:POLL_MS);}
    },
    /** Events whose moment has come. */
    take():Taken[]{
      if(mode==='recording'){
        if(!tape)return [];const {list,length}=tape,here=place(),from=Math.max(played,here-KEPT_S),out:Taken[]=[];
        for(let lap=Math.floor(from/length);lap<=Math.floor(here/length);lap++)for(const {event,moment} of list){const m=moment+lap*length;if(m>from&&m<=here)out.push({event,late:here-m});}
        played=here;return out;
      }
      const here=server()-behind;let n=0;while(n<waiting.length&&waiting[n].moment<=here)n++;
      return waiting.splice(0,n).map(({event,moment})=>({event,late:here-moment})).filter(item=>item.late<WINDOW_S-behind);
    },
    /** Transactions of the last 60 seconds, by the newest block told. */
    recent():readonly CityEvent[]{
      if(mode!=='recording')return answer?.events??[];if(!tape)return [];
      const {list,length}=tape,here=place();return list.filter(({moment})=>((here-moment)%length+length)%length<WINDOW_S).map(item=>item.event);
    },
    onChange(listener:(state:FeedState)=>void){listeners.push(listener);}
  };
}
