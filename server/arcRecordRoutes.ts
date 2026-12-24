import type {Database} from 'bun:sqlite';
import {Router,type Request,type Response} from 'express';
import {COINS,FILTER_KEYS,filterFrom,filterQuery,type RecordPage} from '../src/tx-filter';
import {freeArcRpc,tokenMeta,type RpcCall,type TokenMeta} from './arcMovements';
import {methodNames} from './arcMethodNames';
import {openRecordReader,recordPath,type RecordReader} from './arcRecord';
import {safeError} from './safeLog';

type Options={/** The signed-in account, or null. */userOf(req:Request):string|null;file?:string;rpc?:RpcCall;clock?:()=>number};
const ADDRESS=/^0x[0-9a-f]{40}$/,MAX_TEXT=100,MAX_NAMES=50,STALE_MS=600_000,REOPEN_MS=5000,KEEP_MS=3000,MOST_KEPT=200,MOST_WAITING=20;

/** The transactions of the last 24 hours from our own record: free for the reader and for us, 100 rows at a time. */
export function createArcRecordRoutes(db:Database,{userOf,file=recordPath(db.filename),rpc=freeArcRpc,clock=Date.now}:Options):Router{
  let reader:RecordReader|null=null,opened=-Infinity,naming=false;const kept=new Map<string,{until:number;page:Promise<RecordPage|null>}>();let waiting=0,turn:Promise<unknown>=Promise.resolve();
  const close=()=>{try{reader?.close();}catch{/* It is gone either way. */}reader=null;};
  const open=()=>{if(!reader&&clock()-opened>=REOPEN_MS){opened=clock();reader=openRecordReader(file);}return reader;};

  const meta=(token:string)=>db.query('SELECT symbol,decimals FROM arc_token_meta WHERE address=?').get(token) as TokenMeta|null;
  /** Names are learnt behind the answer; the next one shows them. */
  const learn=(tokens:string[])=>{if(naming||!tokens.length)return;naming=true;void tokenMeta(tokens,rpc).catch(()=>{}).finally(()=>{naming=false;});};
  const search=(text:string,parties:string[])=>{
    const typed=text.toLowerCase();
    return {text,parties,selectors:(db.query('SELECT selector FROM arc_method_names WHERE instr(lower(name),?)>0').all(typed) as {selector:string}[]).map(row=>row.selector),
      tokens:[...(db.query('SELECT address FROM arc_token_meta WHERE instr(lower(symbol),?)>0').all(typed) as {address:string}[]).map(row=>row.address),...COINS.filter(coin=>coin.symbol.toLowerCase().includes(typed)).map(coin=>coin.address)]};
  };

  const router=Router();
  router.get('/',async(req:Request,res:Response)=>{
    res.set('Cache-Control','private, no-store');
    const refuse=(status:number,error:string,code:string)=>res.status(status).json({error,code});
    const given=(name:string)=>{const value=req.query[name];return value===undefined?'':typeof value==='string'?value:null;};
    const parts=FILTER_KEYS.map(key=>[key,given(key)] as const),before=given('before'),text=given('q')?.trim(),names=given('names');
    const params=new URLSearchParams(parts.flatMap(([key,value])=>value?[[key,value]]:[])),filter=filterFrom(params);
    // Only the one spelling that the page writes: a part that would be dropped must not come back as a wider list.
    const same=parts.every(([,value])=>value!==null)&&filterQuery(filter)===parts.flatMap(([key,value])=>value?[`${key}=${value}`]:[]).join('&'),parties=names?names.split(','):[];
    if(!same||filter.who==='me'||before===null||(before&&!/^\d{1,15}$/.test(before))||text===undefined||text.length>MAX_TEXT||names===null||parties.length>MAX_NAMES||!parties.every(item=>ADDRESS.test(item)))return refuse(400,'Filtre okunamadı.','invalid_filter');
    let who:string[]|null=filter.who==='all'?null:[filter.who];
    if(filter.who==='watch'){
      const user=userOf(req);if(!user)return refuse(401,'Takip listen için giriş yap.','sign_in_required');
      who=(db.query('SELECT contract_address AS address FROM arc_contract_watches WHERE user_id=? AND chain_id=5042').all(user) as {address:string}[]).map(row=>row.address.toLowerCase());
    }
    const key=JSON.stringify([filterQuery(filter),who,before,text,parties]),now=clock();
    for(const [name,item] of kept)if(item.until<=now)kept.delete(name);
    // Equal questions share one reading, and different ones wait for each other, so many readers never add up to a blocked server.
    let answer=kept.get(key)?.page;
    if(!answer&&waiting<MOST_WAITING){
      waiting++;const missing=new Set<string>();
      answer=turn.then(()=>open()?.page({filter,who,before:before||null,methods:methodNames,faces:token=>{const face=meta(token);if(!face)missing.add(token);return face||undefined;},...(text?{search:search(text,parties)}:{})})??null)
        .catch((error:unknown)=>{close();console.error('[Arc record] Could not be read:',safeError(error));return null;}).finally(()=>{waiting--;learn([...missing]);});
      turn=answer;if(kept.size<MOST_KEPT)kept.set(key,{until:now+KEEP_MS,page:answer});
    }
    const page=await answer;
    if(!page||clock()-Date.parse(page.coverage.toAt)>STALE_MS){if(answer)close();return refuse(503,'Geçmiş kaydı şu anda okunamadı.','record_unavailable');}
    return res.json(page);
  });
  return router;
}
