import type {CityEvent} from './contract';
import type {CityScene} from './scene';

const RETRY_S=.4,PATIENCE_S=20;
/** Sends each transaction out as a vehicle, or as the train when money arrives. On a full road the reader's own, bridges and large amounts go first. */
export function createDispatcher(scene:Pick<CityScene,'spawn'|'train'>):{add(events:readonly CityEvent[]):void;step(dt:number):void;/** Forgets what still waits. */clear():void;/** Another reader may look now: what waits belongs to nobody. */forget():void}{
  let waiting:{event:CityEvent;since:number}[]=[],time=0,next=0;
  const rank=(event:CityEvent)=>event.own||event.say==='out'||event.say==='bridge'?Infinity:event.coin?event.units:0;
  const send=()=>{next=time+RETRY_S;waiting=waiting.filter(item=>time-item.since<=PATIENCE_S&&!scene.spawn(item.event));};
  return {
    add(events){
      if(!events.length)return;for(const event of events)if(event.say==='in')scene.train(event);else waiting.push({event,since:time});
      waiting.sort((a,b)=>rank(b.event)===rank(a.event)?0:rank(b.event)>rank(a.event)?1:-1);send();
    },
    step(dt){time+=dt;if(time>=next&&waiting.length)send();},
    clear(){waiting=[];},
    forget(){waiting=waiting.map(({event:{own:_,...event},since})=>({event,since}));}
  };
}

/** Transactions that piled up while nobody looked drive on unseen, so they stand all over the city and not at its gate. */
export function catchUp(scene:Pick<CityScene,'warm'>,dispatcher:ReturnType<typeof createDispatcher>,taken:readonly {event:CityEvent;late:number}[]){
  taken.forEach(({event,late},i)=>{dispatcher.add([event]);const gap=late-(taken[i+1]?.late??0);if(gap>0){scene.warm(gap);dispatcher.step(gap);}});
}
