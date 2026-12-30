import type {CityEvent,CityOwn} from './contract';

export type VehicleKind='car'|'van'|'truck';
/** The size of a vehicle is the amount it carries. */
export const kindOf=(event:Pick<CityEvent,'coin'|'units'>):VehicleKind=>event.coin&&event.units>=10_000_000_000?'truck':event.coin&&event.units>=100_000_000?'van':'car';
/** Marks a transaction of the reader. A payment then carries the reader's own part of it. */
export const markOwn=(event:CityEvent,own:CityOwn|undefined):CityEvent=>!own?event:{...event,...(own.way==='act'?{}:{coin:own.coin,units:own.units}),own:{way:own.way,other:own.other}};
export type Counters=Record<VehicleKind|'failed'|'train',number>;
/** Every transaction counts, also one that found no room on the road. */
export function counters(events:readonly CityEvent[]):Counters{
  const n:Counters={car:0,van:0,truck:0,failed:0,train:0};for(const event of events)n[event.say==='failed'?'failed':event.say==='in'?'train':kindOf(event)]++;return n;
}
