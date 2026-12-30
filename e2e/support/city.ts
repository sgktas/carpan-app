import {readFileSync} from 'node:fs';
import {expect,type Page} from '@playwright/test';
import type {CityAnswer,CityEvent,CityGuest,CityHome} from '../../src/city/contract';
import {mockApi,openAs} from './api';

export const RECORDED=JSON.parse(readFileSync(new URL('../../src/city/assets/recording.json',import.meta.url),'utf8')) as CityAnswer,T=RECORDED.events[0].at;
export type Seen={hash:string;state:string;slot:number|null;y:number;event:CityEvent};
type Scene={inspect():{vehicles:(Seen&{event:CityEvent})[];trains:number;badNumbers:number;camera:number[];signs:{slot:number;box:number[]|null}[];flags:{slot:number;at:[number,number]}[];house:[number,number]|null;walls:number;/** The roof of the guest. */guest:[number,number]|null;geometries:number;textures:number};guest(building:CityGuest|null):void;house(on:boolean):void;flag(followed:ReadonlySet<string>):void;visit(slot:number):void;spawn(event:object):boolean;photo(slot:number,width:number,height:number):HTMLCanvasElement|null;screenOf(hash:string):[number,number]|null;warm(seconds:number):void};
export type Hook={__city:{city:Scene|null};__cityTest:object};
/** The recorded minutes told as if they happened now. */
export const live=(more:Partial<CityAnswer>={})=>{const began=Date.now();return ():CityAnswer=>{const at=T+100+Math.floor((Date.now()-began)/1000);return {buildings:RECORDED.buildings,counted:RECORDED.counted,head:{block:1,at},age:1,events:RECORDED.events.filter(event=>event.at<=at&&event.at>at-60),...more};};};
export const moving=(page:Page)=>page.waitForFunction(()=>document.documentElement.classList.contains('moving'),null,{timeout:60_000});
export const NO_HOUSE:CityHome={address:null,count:null,counted:null,events:[]};
/** One page at the lowest quality; without 3D when `flat`. */
export async function openCity(page:Page,answer:()=>unknown,{language='en',flat=false,followed=()=>({addresses:[]}),house=()=>NO_HOUSE,path='/city',more={},early=false}:{language?:'tr'|'en';flat?:boolean;/** What the reader follows. */followed?:()=>unknown;/** The house of the reader. */house?:(call?:unknown)=>unknown;path?:string;/** Other recorded answers. */more?:Record<string,unknown>;/** Goes on before the city or its picture settled. */early?:boolean}={}){
  const errors:string[]=[];page.on('pageerror',error=>errors.push(String(error)));
  await page.addInitScript(off=>{(window as unknown as Hook).__cityTest={level:3,frame:1/60};if(off)HTMLCanvasElement.prototype.getContext=()=>null;},flat);
  await mockApi(page,{'/arc/city':answer,'/arc/city/following':followed,'/arc/city/home':house,...more});await openAs(page,path,{language});if(early)return errors;if(flat)await expect(page.locator('html')).toHaveClass(/still/);else await moving(page);return errors;
}
