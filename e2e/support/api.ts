import {readFileSync} from 'node:fs';
import type {Page} from '@playwright/test';

const recorded=JSON.parse(readFileSync(new URL('../fixtures/public.json',import.meta.url),'utf8')) as {capturedAt:string;answers:Record<string,unknown>};
/** The page clock stands at the moment the public answers were recorded, so "3 s ago" never changes. */
export const CAPTURED_AT=recorded.capturedAt;
export const GUEST={demoMode:false,xLoginAvailable:false,googleLoginAvailable:true,emailLoginAvailable:true,authenticated:false,user:null,session:null};
export const MEMBER={...GUEST,authenticated:true,session:{method:'email',createdAt:'2026-12-01T00:00:00.000Z',expiresAt:'2027-01-01T00:00:00.000Z'},user:{
  id:'user-test',xId:null,authMethod:'email',email:'test@example.org',xHandle:'test',xDisplayName:'Test',publicHandle:null,publicName:null,walletAddress:null,walletVerifiedAt:null,
  freeSlots:0,freeSlotsGrantedAt:null,totalFreeParticipations:0,onboardingUnlocked:true,pilotFounderAccess:false,pilotFounderGrantedBy:null,pilotFounderGrantedAt:null,role:'user',isDemo:false,createdAt:'2026-12-01T00:00:00.000Z',linkedMethods:[]}};

export type Call={method:string;path:string;body:unknown};
export type Answer=unknown|((call:Call)=>unknown);
/** Thrown by an answer to send an error status instead of a body. */
export class Refusal{constructor(readonly status:number,readonly error:string){}}

/** Answers every /api request from `routes` ("GET /path?query" or "/path"), then from the recorded public answers.
 *  Anything else gets 404 and is listed in `unexpected`. Requests that leave this computer are cut. */
export async function mockApi(page:Page,routes:Record<string,Answer>={}):Promise<{unexpected:string[];calls:Call[]}>{
  const unexpected:string[]=[],calls:Call[]=[];
  const known:Record<string,Answer>={...recorded.answers,'/auth/status':GUEST,'/arc/city/following':{addresses:[]},'/arc/city/home':{address:null,count:null,counted:null,events:[]},...routes};
  await page.route(url=>!['127.0.0.1','localhost'].includes(url.hostname),route=>route.abort());
  await page.route('**/api/**',async route=>{
    const request=route.request(),url=new URL(request.url()),path=url.pathname.replace(/^\/api/,''),full=path+url.search,method=request.method();
    const call:Call={method,path:full,body:request.postData()?JSON.parse(request.postData()!):null};calls.push(call);
    const key=[`${method} ${full}`,`${method} ${path}`,...(method==='GET'?[full,path]:[])].find(name=>name in known);
    if(!key){unexpected.push(`${method} ${full}`);await route.fulfill({status:404,json:{error:'Not recorded'}});return;}
    const answer=known[key],value=await (typeof answer==='function'?(answer as (call:Call)=>unknown)(call):answer);
    if(value instanceof Refusal)await route.fulfill({status:value.status,json:{error:value.error}});else await route.fulfill({json:value});
  });
  return {unexpected,calls};
}

/** Language, theme and clock are fixed before the first script runs. */
export async function openAs(page:Page,path:string,{language='tr',theme='dark'}:{language?:'tr'|'en';theme?:'dark'|'light'}={}){
  await page.clock.setFixedTime(new Date(CAPTURED_AT));
  await page.addInitScript(([lang,mode,key])=>{if(sessionStorage.getItem('e2e'))return;sessionStorage.setItem('e2e','1');localStorage.setItem(key,lang);localStorage.setItem('carpan.theme',mode);},[language,theme,LANGUAGE_KEY] as const);
  await page.goto(path);
}
const LANGUAGE_KEY='carpan-language';
