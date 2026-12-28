import type {CityEvent} from './contract';
import type {CityScene} from './scene';

export type VehicleKind='car'|'van'|'truck';
/** The size of a vehicle is the amount it carries. */
export const kindOf=(event:Pick<CityEvent,'coin'|'units'>):VehicleKind=>event.coin&&event.units>=10_000_000_000?'truck':event.coin&&event.units>=100_000_000?'van':'car';
export type Counters=Record<VehicleKind|'failed'|'train',number>;
/** Every transaction counts, also one that found no room on the road. */
export function counters(events:readonly CityEvent[]):Counters{
  const n:Counters={car:0,van:0,truck:0,failed:0,train:0};for(const event of events)n[event.say==='failed'?'failed':event.say==='in'?'train':kindOf(event)]++;return n;
}

const RETRY_S=.4,PATIENCE_S=20;
/** Sends each transaction out as a vehicle, or as the train when money arrives. On a full road bridges and large amounts go first. */
export function createDispatcher(scene:Pick<CityScene,'spawn'|'train'>):{add(events:readonly CityEvent[]):void;step(dt:number):void;/** Forgets what still waits. */clear():void}{
  let waiting:{event:CityEvent;since:number}[]=[],time=0,next=0;
  const rank=(event:CityEvent)=>event.say==='out'||event.say==='bridge'?Infinity:event.coin?event.units:0;
  const send=()=>{next=time+RETRY_S;waiting=waiting.filter(item=>time-item.since<=PATIENCE_S&&!scene.spawn(item.event));};
  return {
    add(events){
      if(!events.length)return;for(const event of events)if(event.say==='in')scene.train(event);else waiting.push({event,since:time});
      waiting.sort((a,b)=>rank(b.event)===rank(a.event)?0:rank(b.event)>rank(a.event)?1:-1);send();
    },
    step(dt){time+=dt;if(time>=next&&waiting.length)send();},
    clear(){waiting=[];}
  };
}

/** Transactions that piled up while nobody looked drive on unseen, so they stand all over the city and not at its gate. */
export function catchUp(scene:Pick<CityScene,'warm'>,dispatcher:ReturnType<typeof createDispatcher>,taken:readonly {event:CityEvent;late:number}[]){
  taken.forEach(({event,late},i)=>{dispatcher.add([event]);const gap=late-(taken[i+1]?.late??0);if(gap>0){scene.warm(gap);dispatcher.step(gap);}});
}
