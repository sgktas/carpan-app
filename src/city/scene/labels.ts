import type {CityEvent} from '../contract';
import type {Place} from './buildings';
import type {Stage} from './look';
import {V,type Car} from './plan';

/** The amounts that ride above the largest payments and rise from a building when 100 or more arrive. */
export function createLabels({camera,phone}:Stage,layer:HTMLElement,amountOf:(event:CityEvent)=>string|null,/** What stands above the reader's own payment. */ownOf:(event:CityEvent)=>string|null){
  const at=V(),add=(name:string)=>{const item=document.createElement('div');item.className=name;layer.append(item);return item;};
  const riders=Array.from({length:phone?3:6},()=>({item:add('rider'),car:null as Car|null})),tags:{item:HTMLElement;x:number;y:number;z:number;age:number}[]=[];let wait=0;
  /** Never over the words of the page. */
  let taken:readonly number[][]=[];
  function put(item:HTMLElement,x:number,y:number,z:number,rises=0){
    at.set(x,y,z).project(camera);const half=rises?item.offsetWidth/2+8:56,x0=(at.x*.5+.5)*innerWidth,left=rises?Math.min(Math.max(x0,half),innerWidth-half):x0;let top=(.5-at.y*.5)*innerHeight,seen=false;
    // The reader's own payment stays whole at the edge and climbs over the words rather than disappear behind them.
    for(let k=0;k<=rises&&!seen;k++){if(k)top-=16;seen=at.z<1&&Math.abs(at.x)<.97&&Math.abs(at.y)<.95&&!taken.some(([a,b,c,d])=>left+half>a&&left-half<c&&top+26>b&&top-18<d);}item.style.visibility=seen?'visible':'hidden';
    if(seen)item.style.transform=`translate(${left.toFixed(1)}px,${top.toFixed(1)}px)`;
  }
  return {
    arrived(place:Place|undefined,event:CityEvent){const text=place&&(event.own||event.units>=1e8)&&amountOf(event);if(!place||!text||tags.some(tag=>tag.x===place.x&&tag.z===place.z))return;const item=add('tag');item.textContent=`+${text}`;tags.push({item,x:place.x,y:place.h+1,z:place.z,age:0});},
    step(dt:number,cars:readonly Car[],words:readonly number[][]){
      taken=words;
      for(let k=tags.length-1;k>=0;k--){const tag=tags[k];tag.age+=dt;if(tag.age>3.6){tag.item.remove();tags.splice(k,1);continue;}put(tag.item,tag.x,tag.y+2.6+tag.age*.9,tag.z);tag.item.style.opacity=String(Math.min(1,tag.age*4,(3.6-tag.age)*1.6));}
      if((wait-=dt)<=0){wait=.4;const best=cars.filter(car=>(car.event.own?ownOf(car.event):car.event.units>=1e9&&car.age>1&&amountOf(car.event))&&!car.gone).sort((a,b)=>Number(!!b.event.own)-Number(!!a.event.own)||b.event.units-a.event.units);riders.forEach((rider,k)=>{rider.car=best[k]??null;rider.item.classList.toggle('own',!!rider.car?.event.own);rider.item.textContent=rider.car?(rider.car.event.own?ownOf:amountOf)(rider.car.event):'';});}
      for(const {item,car} of riders)if(car&&!car.gone)put(item,car.x,car.y+(car.kind==='truck'?1.9:1.4),car.z,car.event.own?14:0);else item.style.visibility='hidden';
    },
    /** Another reader may look now: nothing own stays above the road. */
    forget(){wait=0;for(const rider of riders)if(rider.car?.event.own)rider.car=null;},
    clear(){for(const {item} of tags.splice(0))item.remove();for(const rider of riders)rider.car=null;},
    dispose(){for(const {item} of [...tags,...riders])item.remove();}};
}
