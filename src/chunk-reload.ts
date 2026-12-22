/** After a release an open tab still asks for page files that no longer exist. One reload fetches the new build. */
export const CHUNK_RELOAD_KEY='carpan.chunk-reload';
const RELOAD_INTERVAL_MS=10*60_000;
/** How long a requested reload may take before the page falls back to the error screen. */
const RELOAD_WAIT_MS=10_000;
const CHUNK_MESSAGES=/dynamically imported module|importing a module script failed|is not a valid javascript mime type|unable to preload css/i;

export function isChunkLoadError(error:unknown):boolean{
  return error instanceof Error&&CHUNK_MESSAGES.test(error.message);
}
export function shouldReloadForChunk(error:unknown,lastReloadAt:number|null,now:number):boolean{
  // A last reload in the future means the clock moved back; waiting is safer than looping.
  return isChunkLoadError(error)&&(lastReloadAt===null||now-lastReloadAt>=RELOAD_INTERVAL_MS);
}

/** These pages can have a wallet request or a transfer running. A reload there could lose its result,
 * and the work may outlive the page, so the memory lasts until the tab loads a new document. */
const WALLET_PAGES=/^\/(bridge|pay|finance|settings|wallet|arc\/tools|escrow-test)(\/|$)/;
export function createWalletPageMemory(){
  let seen=false;
  return {shown:(pathname:string)=>{if(WALLET_PAGES.test(pathname))seen=true;},possible:()=>seen};
}
export const walletPages=createWalletPageMemory();

export type ReloadHost={storage:()=>Pick<Storage,'getItem'|'setItem'>;now:()=>number;reload:()=>void;online:()=>boolean;walletFlowPossible:()=>boolean};
const browserHost:ReloadHost={
  storage:()=>window.sessionStorage,now:()=>Date.now(),reload:()=>window.location.reload(),
  // Reloading without a connection would replace the site with the browser's offline page.
  online:()=>navigator.onLine!==false,walletFlowPossible:walletPages.possible,
};
function reloadOnce(error:unknown,host:ReloadHost):boolean{
  if(!isChunkLoadError(error)||!host.online()||host.walletFlowPossible())return false;
  try{
    const storage=host.storage(),now=host.now(),stored=storage.getItem(CHUNK_RELOAD_KEY),last=stored?Number(stored):NaN;
    if(!shouldReloadForChunk(error,Number.isFinite(last)?last:null,now))return false;
    storage.setItem(CHUNK_RELOAD_KEY,String(now));
    // Without a guard that survives the reload, a missing file would reload forever.
    if(storage.getItem(CHUNK_RELOAD_KEY)!==String(now))return false;
  }catch{return false;}
  host.reload();
  return true;
}

const failedLoads=new WeakSet<object>();
/** Loads a routed page. This is the only place that may reload the site by itself. */
export async function loadPage<T>(read:()=>Promise<T>,host:ReloadHost=browserHost,waitMs=RELOAD_WAIT_MS):Promise<T>{
  try{return await read();}
  catch(error){
    if(error instanceof Error)failedLoads.add(error);
    // Keep the loading state while the browser reloads, but never longer than the wait.
    if(reloadOnce(error,host))await new Promise(resolve=>setTimeout(resolve,waitMs));
    throw error;
  }
}
/** React.lazy remembers a failed load, so rendering again cannot fix it; only a new document can. */
export function needsDocumentReload(error:unknown):boolean{
  return isChunkLoadError(error)||error instanceof Error&&failedLoads.has(error);
}
