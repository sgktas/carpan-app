// Records the public answers used by the browser checks. Run by hand: node e2e/support/capture.mjs
// Only unauthenticated, public chain and catalogue data is stored.
import {writeFileSync} from 'node:fs';
const base='https://carpan.app/api',net='/onchain/networks/5042';
const paths=['/arc/deployments','/arc/verified','/arc/status','/ecosystem','/ecosystem/updates','/ecosystem/markets?view=top','/ecosystem/markets?view=new','/onchain/bridge/live','/onchain/networks',`${net}/live`,...['transfers','transactions','blocks','tokens','verified','txChart','stats'].map(kind=>`${net}/data?kind=${kind}`)];
const limit={projects:12,items:12,rows:12,data:8,transactions:50,blocks:20},out={capturedAt:new Date().toISOString(),answers:{}};
const trim=(value,path)=>{
  if(Array.isArray(value))return value.slice(0,8);
  if(!value||typeof value!=='object')return value;
  return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,Array.isArray(item)&&limit[key]&&!path.includes('txChart')?item.slice(0,limit[key]):item]));
};
for(const path of paths){
  const response=await fetch(base+path,{signal:AbortSignal.timeout(15000)});
  if(!response.ok){console.log('skipped',response.status,path);continue;}
  // Long call data is cut: only its first bytes (the method code) are read by the pages.
  out.answers[path]=trim(JSON.parse(await response.text(),(_key,item)=>typeof item==='string'&&item.startsWith('0x')&&item.length>400?item.slice(0,138):item),path);
}
const file=new URL('../fixtures/public.json',import.meta.url);
writeFileSync(file,JSON.stringify(out));
console.log(Object.keys(out.answers).length,'answers',JSON.stringify(out).length,'bytes');
