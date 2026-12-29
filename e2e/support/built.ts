import {existsSync,readFileSync,statSync} from 'node:fs';

const dist=new URL('../../.local/e2e-dist/',import.meta.url),file=(name:string)=>new URL(name,dist);
/** Files of the built client that a page asks for before any code runs on demand, with their sizes. */
export function staticFiles(page:string){
  const found=new Map<string,{bytes:number;text:string}>(),add=(name:string)=>{
    if(found.has(name))return;const text=readFileSync(file(name),'utf8');found.set(name,{bytes:statSync(file(name)).size,text});
    if(name.endsWith('.js'))for(const match of text.matchAll(/(?:\bfrom|\bimport)\s*["']\.\/([\w.-]+\.js)["']/g))add(`assets/${match[1]}`);
  };
  // A file that is only announced (data-later) is not part of the first code.
  for(const match of readFileSync(file(page),'utf8').replace(/<link[^>]*data-later[^>]*>/g,'').matchAll(/(?:src|href)="\/(assets\/[\w.-]+\.(?:js|css))"/g))add(match[1]);
  return found;
}
/** Files that the code of a page asks for later. */
export function laterFiles(page:string){
  const now=staticFiles(page),later=new Set<string>();
  for(const {text} of now.values())for(const match of text.matchAll(/import\(\s*["'`]\.\/([\w.-]+\.js)["'`]/g))if(existsSync(file(`assets/${match[1]}`))&&!now.has(`assets/${match[1]}`))later.add(`assets/${match[1]}`);
  return [...later];
}
