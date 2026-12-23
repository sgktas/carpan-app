import {expect,test} from 'bun:test';
import {CHUNK_RELOAD_KEY,createWalletPageMemory,isChunkLoadError,loadPage,needsDocumentReload,shouldReloadForChunk,type ReloadHost} from '../src/chunk-reload';
import {hasPendingPageLoads,withPageLoading} from '../src/hooks/usePageLoading';

const chunk=()=>new TypeError('Failed to fetch dynamically imported module: https://carpan.app/assets/BridgePage-abc.js');
function host(over:Partial<ReloadHost>={}){
  const values=new Map<string,string>();let reloads=0;
  const value:ReloadHost={storage:()=>({getItem:k=>values.get(k)??null,setItem:(k,v)=>{values.set(k,v);}}),now:()=>1_000_000,reload:()=>{reloads++;},online:()=>true,walletFlowPossible:()=>false,...over};
  return {value,values,get reloads(){return reloads;}};
}
const settled=(p:Promise<unknown>)=>Promise.race([p.then(()=>'loaded',e=>e as unknown),new Promise(r=>setTimeout(()=>r('pending'),5))]);

test('only a missing page file counts as a chunk error, in every browser wording',()=>{
  expect(isChunkLoadError(chunk())).toBe(true);
  expect(isChunkLoadError(new TypeError('error loading dynamically imported module: https://carpan.app/assets/a.js'))).toBe(true);
  expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true);
  expect(isChunkLoadError(new TypeError("'text/html' is not a valid JavaScript MIME type."))).toBe(true);
  expect(isChunkLoadError(new Error('Unable to preload CSS for /assets/BridgePage-abc.css'))).toBe(true);
  for(const other of [new TypeError('Failed to fetch'),new Error('User rejected the request.'),null,undefined,'x'])expect(isChunkLoadError(other)).toBe(false);
});

test('the automatic reload runs at most once in ten minutes',()=>{
  expect(shouldReloadForChunk(chunk(),null,1_000_000)).toBe(true);
  expect(shouldReloadForChunk(chunk(),1_000_000,1_000_000)).toBe(false);
  expect(shouldReloadForChunk(chunk(),1_000_000,1_000_000+599_999)).toBe(false);
  expect(shouldReloadForChunk(chunk(),1_000_000,1_000_000+600_000)).toBe(true);
  // A clock set back must not open the door to a loop.
  expect(shouldReloadForChunk(chunk(),2_000_000,1_000_000)).toBe(false);
  expect(shouldReloadForChunk(new Error('render bug'),null,1_000_000)).toBe(false);
});

test('a missing page file reloads once; the guard survives the reload and the second failure is reported',async()=>{
  const h=host();
  expect(await settled(loadPage(()=>Promise.reject(chunk()),h.value))).toBe('pending');
  expect(h.reloads).toBe(1);expect(h.values.get(CHUNK_RELOAD_KEY)).toBe('1000000');
  const error=chunk();
  expect(await settled(loadPage(()=>Promise.reject(error),h.value))).toBe(error);
  expect(h.reloads).toBe(1);expect(needsDocumentReload(error)).toBe(true);
});

test('blocked storage, being offline or an open wallet flow leave the reload to the user',async()=>{
  const blocked=()=>{throw new DOMException('denied','SecurityError');};
  const silent=()=>({getItem:()=>null,setItem:()=>{}});
  for(const over of [{storage:blocked},{storage:silent},{online:()=>false},{walletFlowPossible:()=>true}] as Partial<ReloadHost>[]){
    const h=host(over),error=chunk();
    expect(await settled(loadPage(()=>Promise.reject(error),h.value))).toBe(error);
    expect(h.reloads).toBe(0);expect(h.values.size).toBe(0);
  }
});

test('an error inside a page never reloads by itself but is retried with a fresh document',async()=>{
  const h=host(),error=new ReferenceError('x is not defined');
  expect(await settled(loadPage(()=>Promise.reject(error),h.value))).toBe(error);
  expect(h.reloads).toBe(0);
  // React.lazy caches the rejection, so a state reset alone would show the same error again.
  expect(needsDocumentReload(error)).toBe(true);expect(needsDocumentReload(new Error('render bug'))).toBe(false);
});

test('a reload that the browser does not perform still ends in the error screen',async()=>{
  const h=host(),error=chunk();
  expect(await loadPage(()=>Promise.reject(error),h.value,1).catch(e=>e as unknown)).toBe(error);
  expect(h.reloads).toBe(1);
});

test('every failure path releases the full-page loading overlay',async()=>{
  const blocked=host({online:()=>false}),reloading=host();
  const failed=withPageLoading(()=>loadPage(()=>Promise.reject(chunk()),blocked.value));
  expect(hasPendingPageLoads()).toBe(true);await failed.catch(()=>{});expect(hasPendingPageLoads()).toBe(false);
  await withPageLoading(()=>loadPage(()=>Promise.reject(chunk()),reloading.value,1)).catch(()=>{});
  expect(reloading.reloads).toBe(1);expect(hasPendingPageLoads()).toBe(false);
});

test('once a page with wallet actions was open, this tab no longer reloads itself',()=>{
  for(const path of ['/bridge','/pay/abc','/finance','/finance/collections','/finance/invoices','/arc/tools','/settings','/wallet/setup']){
    const memory=createWalletPageMemory();expect(memory.possible()).toBe(false);
    memory.shown(path);memory.shown('/');expect(memory.possible()).toBe(true);
  }
  const reading=createWalletPageMemory();
  for(const path of ['/','/arc','/arc/addresses/0xabc','/arc/contracts/0xabc','/arc/tx/0xabc','/arc/blocks/1','/ecosystem','/about','/payments'])reading.shown(path);
  expect(reading.possible()).toBe(false);
});
