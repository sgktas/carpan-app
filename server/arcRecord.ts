import {Database} from 'bun:sqlite';
import {existsSync} from 'node:fs';
import path from 'node:path';
import type {LiveTx,TxMovement} from '../src/chain-explorer';
import {COINS,KIND_GROUPS,RECORD_HOURS,coinOf,minimumUnits,partiesOf,toldAmounts,tokensOf,type Filter,type RecordPage} from '../src/tx-filter';
import {describeTransaction,type TxSentence} from '../src/tx-sentence';
import {tokenFace,type TokenMeta} from './arcMovements';

/** Every transaction of the last 24 hours, in a file of its own. It holds nothing that cannot be read from the chain again, so it is never backed up:
 * when it is lost or its layout changes it starts empty. The indexer writes, the API only reads. */
export type RecordTx={hash:string;from:string;to:string|null;created:string|null;/** Null with what follows from it when the receipt could not be read. */ok:boolean|null;selector:string|null;value:string;gasUsed:string|null;gasLimit:string;gasPrice:string|null;nonce:number;movements:TxMovement[]|null};
export type RecordBlock={number:number;/** Unix seconds. */at:number;txs:RecordTx[]};
export const recordPath=(database:string)=>process.env.ARC_RECORD_PATH||path.join(path.dirname(database),'arc-transactions.sqlite');

const VERSION=1,SPACE=100_000,PAGE=100,DAY=RECORD_HOURS*3600,PRUNE_BLOCKS=400,MOST_TALLIES=60,MOST_FOUND=2000;
const ZERO=`0x${'0'.repeat(40)}`,KEPT=[ZERO,...COINS.map(coin=>coin.address)];
/** The order is the stored number: only ever add at the end. */
const KINDS:TxSentence['kind'][]=['call','create','send','approve','bridge','liquidity','swap','deposit','receive','move','mint','burn','many'];
/** Names that change what the sentence says; every other name is only shown. */
const TELLING=/^(mint|increaseLiquidity|addLiquidity|approve|receiveMessage)$/;
/** One row per transaction for the filters, its rest in `detail`, so a filter reads little. `marks` finds the rows of an address or a token.
 * Amounts are whole units of the token's last decimal, never fractions. */
const LAYOUT=`CREATE TABLE blocks(number INTEGER PRIMARY KEY,at INTEGER NOT NULL,starts INTEGER NOT NULL);
  CREATE INDEX blocks_at ON blocks(at);CREATE INDEX blocks_starts ON blocks(number) WHERE starts=1;
  CREATE TABLE who(id INTEGER PRIMARY KEY,address BLOB NOT NULL UNIQUE);
  CREATE TABLE tx(id INTEGER PRIMARY KEY,ok INTEGER NOT NULL,kind INTEGER NOT NULL,coins INTEGER NOT NULL,usdc INTEGER NOT NULL,eurc INTEGER NOT NULL,btc INTEGER NOT NULL,sel TEXT);
  CREATE TABLE detail(id INTEGER PRIMARY KEY,hash BLOB NOT NULL,sender INTEGER NOT NULL,target INTEGER,created INTEGER,value TEXT NOT NULL,gas_used TEXT NOT NULL,gas_limit TEXT NOT NULL,gas_price TEXT NOT NULL,nonce INTEGER NOT NULL,moves TEXT NOT NULL);
  CREATE INDEX detail_hash ON detail(hash);
  CREATE TABLE marks(who INTEGER NOT NULL,role INTEGER NOT NULL,id INTEGER NOT NULL,PRIMARY KEY(who,role,id)) WITHOUT ROWID;
  CREATE TABLE learnt(sel TEXT PRIMARY KEY);`;
const PARTY=0,TOKEN=1,/** In `ok`, beside 0 and 1. */UNKNOWN=2;

const bytes=(hex:string)=>Buffer.from(hex.slice(2),'hex'),hexOf=(value:Uint8Array)=>`0x${Buffer.from(value).toString('hex')}`;
type Row={id:number;ok:number;sel:string|null;hash:Uint8Array;sender:number;target:number|null;created:number|null;value:string;gas_used:string;gas_limit:string;gas_price:string;nonce:number;moves:string;at:number};
const ROW='SELECT t.id,t.ok,t.sel,d.hash,d.sender,d.target,d.created,d.value,d.gas_used,d.gas_limit,d.gas_price,d.nonce,d.moves,b.at FROM tx t JOIN detail d ON d.id=t.id JOIN blocks b ON b.number=t.id/100000';

const packMoves=(movements:TxMovement[],idOf:(address:string)=>number)=>movements.map(item=>`${idOf(item.from)},${idOf(item.to)},${idOf(item.token)},${item.nftId===null?item.raw:`#${item.nftId}`}`).join(';');
const readMoves=(moves:string)=>moves?moves.split(';').map(item=>{const [from,to,token,size]=item.split(',');return {from:Number(from),to:Number(to),token:Number(token),size};}):[];

type Names=(selectors:string[])=>Record<string,string>;type Faces=(token:string)=>TokenMeta|undefined;
function liveOf(row:Row,addressOf:(id:number)=>string,methods:Record<string,string>,faces:Faces):LiveTx{
  return {hash:hexOf(row.hash),from:addressOf(row.sender),to:row.target===null?null:addressOf(row.target),created:row.created===null?null:addressOf(row.created),block:Math.floor(row.id/SPACE),position:row.id%SPACE,timestamp:new Date(row.at*1000).toISOString(),
    selector:row.sel,method:row.sel&&(methods[row.sel]||row.sel),value:row.value,gasLimit:row.gas_limit,nonce:row.nonce,
    ...(row.ok===UNKNOWN?{ok:null,fee:null,gasUsed:null,gasPrice:null}:{ok:!!row.ok,fee:(BigInt(row.gas_used)*BigInt(row.gas_price)).toString(),gasUsed:row.gas_used,gasPrice:row.gas_price}),
    movements:row.ok===UNKNOWN?null:readMoves(row.moves).map(item=>{const token=addressOf(item.token),nft=item.size.startsWith('#');return {from:addressOf(item.from),to:addressOf(item.to),token,...tokenFace(token,faces(token)),raw:nft?null:item.size,nftId:nft?item.size.slice(1):null};})};
}
/** What the filters ask of a row. */
function columnsOf(tx:LiveTx){
  const sentence=describeTransaction(tx),told=toldAmounts(tx,sentence),tokens=tokensOf(tx,sentence);
  return {kind:KINDS.indexOf(sentence.kind),coins:COINS.reduce((bits,coin,i)=>tokens.has(coin.address)?bits|1<<i:bits,0),told,tokens:[...tokens].filter(token=>!coinOf(token)),parties:[...partiesOf(tx)]};
}
/** The addresses of a set of rows, each asked once. */
function addressBook(db:Database){
  const seen=new Map<number,string>(),one=db.query('SELECT address FROM who WHERE id=?');
  return (id:number)=>{let address=seen.get(id);if(!address){address=hexOf((one.get(id) as {address:Uint8Array}).address);seen.set(id,address);}return address;};
}
/** The unbroken run that ends at the newest block, at most 24 hours of it. */
function coverageOf(db:Database):{from:number;to:number;fromAt:number;toAt:number}|null{
  const last=db.query('SELECT number,at FROM blocks ORDER BY number DESC LIMIT 1').get() as {number:number;at:number}|null;if(!last)return null;
  // Without a mark the run began before the oldest block still kept.
  const run=(db.query('SELECT MAX(number) AS n FROM blocks WHERE starts=1').get() as {n:number|null}).n??0;
  const first=db.query('SELECT number,at FROM blocks WHERE at>=? AND number>=? ORDER BY at,number LIMIT 1').get(last.at-DAY,run) as {number:number;at:number};
  return {from:first.number,to:last.number,fromAt:first.at,toAt:last.at};
}

export type RecordStore=ReturnType<typeof openRecord>;
export function openRecord(file:string){
  const db=new Database(file,{create:true});
  db.exec('PRAGMA busy_timeout=2000;PRAGMA journal_mode=WAL;PRAGMA synchronous=NORMAL');
  if((db.query('PRAGMA user_version').get() as {user_version:number}).user_version!==VERSION)db.transaction(()=>{
    for(const {name} of db.query("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all() as {name:string}[])db.exec(`DROP TABLE "${name}"`);
    db.exec(LAYOUT);for(const address of KEPT)db.query('INSERT INTO who(address) VALUES(?)').run(bytes(address));
    db.exec(`PRAGMA user_version=${VERSION}`);
  }).immediate();
  const findWho=db.query('SELECT id FROM who WHERE address=?'),addWho=db.query('INSERT INTO who(address) VALUES(?) RETURNING id');
  const idOf=(address:string)=>((findWho.get(bytes(address))||addWho.get(bytes(address))) as {id:number}).id;
  const addTx=db.query('INSERT INTO tx(id,ok,kind,coins,usdc,eurc,btc,sel) VALUES(?,?,?,?,?,?,?,?)'),addMark=db.query('INSERT OR IGNORE INTO marks(who,role,id) VALUES(?,?,?)');
  const addDetail=db.query('INSERT INTO detail(id,hash,sender,target,created,value,gas_used,gas_limit,gas_price,nonce,moves) VALUES(?,?,?,?,?,?,?,?,?,?,?)');
  const newest=()=>db.query('SELECT number,at FROM blocks ORDER BY number DESC LIMIT 1').get() as {number:number;at:number}|null;
  const add=db.transaction((block:RecordBlock,methods:Record<string,string>)=>{
    const last=newest();if(last&&block.number<=last.number)return;
    db.query('INSERT INTO blocks(number,at,starts) VALUES(?,?,?)').run(block.number,block.at,last?.number===block.number-1?0:1);
    block.txs.forEach((tx,position)=>{
      const id=block.number*SPACE+position,live:LiveTx={...tx,block:block.number,position,timestamp:null,method:tx.selector&&(methods[tx.selector]||tx.selector),fee:null},own=columnsOf(live);
      addTx.run(id,tx.ok===null?UNKNOWN:tx.ok?1:0,own.kind,own.coins,own.told.usdc,own.told.eurc,own.told.btc,tx.selector);
      addDetail.run(id,bytes(tx.hash),idOf(tx.from),tx.to&&idOf(tx.to),tx.created&&idOf(tx.created),tx.value,tx.gasUsed||'',tx.gasLimit,tx.gasPrice||'',tx.nonce,packMoves(tx.movements||[],idOf));
      for(const address of own.parties)addMark.run(idOf(address),PARTY,id);
      for(const token of own.tokens)addMark.run(idOf(token),TOKEN,id);
    });
  });
  /** Takes away one part of what is too old or lies before a gap; true while there is more. */
  const prune=db.transaction(():boolean=>{
    const from=coverageOf(db)?.from,old=db.query('SELECT number FROM blocks ORDER BY number LIMIT 1').get() as {number:number}|null;
    if(from===undefined||!old||old.number>=from)return false;
    const {cut}=db.query('SELECT MAX(number)+1 AS cut FROM (SELECT number FROM blocks WHERE number<? ORDER BY number LIMIT ?)').get(from,PRUNE_BLOCKS) as {cut:number};
    const drop=db.query('DELETE FROM marks WHERE who=? AND role IN (0,1) AND id=?');
    for(const row of db.query('SELECT id,sender,target,created,moves FROM detail WHERE id<?').all(cut*SPACE) as Pick<Row,'id'|'sender'|'target'|'created'|'moves'>[])
      for(const who of new Set([row.sender,row.target,row.created,...readMoves(row.moves).flatMap(item=>[item.from,item.to,item.token])]))if(who!==null)drop.run(who,row.id);
    for(const table of ['tx','detail'])db.query(`DELETE FROM ${table} WHERE id<?`).run(cut*SPACE);
    db.query('DELETE FROM blocks WHERE number<?').run(cut);
    return cut<from;
  });
  /** Forgets the addresses that no row names any more. */
  const tidy=()=>{db.query('DELETE FROM who WHERE id>? AND NOT EXISTS(SELECT 1 FROM marks WHERE marks.who=who.id)').run(KEPT.length);};
  /** Method names come a few at a time; the ones that change the sentence are applied to the rows already here. */
  const learn=db.transaction((methods:Record<string,string>)=>{
    for(const [selector,name] of Object.entries(methods)){
      if(!TELLING.test(name)||db.query('SELECT 1 FROM learnt WHERE sel=?').get(selector))continue;
      const addressOf=addressBook(db),change=db.query('UPDATE tx SET kind=?,coins=?,usdc=?,eurc=?,btc=? WHERE id=?');
      for(const row of db.query(`${ROW} WHERE t.sel=? AND t.ok=1`).all(selector) as Row[]){
        const own=columnsOf(liveOf(row,addressOf,methods,()=>undefined));change.run(own.kind,own.coins,own.told.usdc,own.told.eurc,own.told.btc,row.id);
        for(const token of own.tokens)addMark.run(idOf(token),TOKEN,row.id);
      }
      db.query('INSERT INTO learnt(sel) VALUES(?)').run(selector);
    }
  });
  return {newest,add:(block:RecordBlock,methods:Record<string,string>)=>{add.immediate(block,methods);},prune:()=>prune.immediate(),tidy,learn:(methods:Record<string,string>)=>{learn.immediate(methods);},close:()=>db.close()};
}

/** A typed text, already looked up where only the main database knows the answer. */
export type RecordSearch={text:string;selectors:string[];tokens:string[];parties:string[]};
export type RecordQuery={filter:Filter;/** The addresses that "whose" stands for; null for everyone. */who:string[]|null;before:string|null;methods:Names;/** Asked for every token but USDC, which needs no name. */faces?:Faces;search?:RecordSearch};
export type RecordReader=NonNullable<ReturnType<typeof openRecordReader>>;
/** A finished stretch of blocks never changes, so what a filter found in it is counted once. Its rows are kept too when they are few. */
type Stretch={n:number;ids:number[]|null};
type Tally={learnt:number;stretches:Map<number,unknown>};
type Bound=Record<string,string|number|Uint8Array>;
/** Null while there is no record, or one of another version. A whole day is counted in short turns, so the other requests of the server go on between them. */
export function openRecordReader(file:string,{stretch=1000,turn=15}:{/** Blocks counted together. */stretch?:number;/** Stretches counted before the others get their turn. */turn?:number}={}){
  if(!existsSync(file))return null;
  const db=new Database(file,{readwrite:true,create:false}),SPAN=stretch*SPACE;let closed=false;
  try{db.exec('PRAGMA busy_timeout=1000;PRAGMA query_only=ON');if((db.query('PRAGMA user_version').get() as {user_version:number}).user_version!==VERSION){db.close();return null;}}catch(error){db.close();throw error;}

  /** The filter as SQL over `tx t`, between the ids $lo and $hi. */
  const whereOf=({filter,who,search}:RecordQuery):{sql:string;args:Bound}=>{
    const args:Bound={},bind=(value:string|number|Uint8Array)=>{const name=`$p${Object.keys(args).length}`;args[name]=value;return name;};
    const idsOf=(addresses:string[])=>addresses.flatMap(address=>(db.query('SELECT id FROM who WHERE address=?').get(bytes(address)) as {id:number}|null)?.id??[]);
    const marked=(ids:number[],...roles:number[])=>ids.length?`t.id IN (SELECT id FROM marks WHERE who IN (SELECT value FROM json_each(${bind(JSON.stringify(ids))})) AND role IN (${roles.join(',')}) AND id>=$lo AND id<$hi)`:'0';
    const holding=(tokens:string[])=>{const bits=COINS.reduce((sum,coin,i)=>tokens.includes(coin.address)?sum|1<<i:sum,0),other=marked(idsOf(tokens),TOKEN);return bits?`((t.coins&${bits})<>0 OR ${other})`:other;};
    const searching=({text,selectors,tokens,parties}:RecordSearch)=>{
      const typed=text.trim().toLowerCase(),any:string[]=[],block=/^\d{1,3}([.,]\d{3})+$/.test(typed)?typed.replace(/[.,]/g,''):typed;
      if(/^\d{3,}$/.test(block))any.push(`instr(CAST(t.id/${SPACE} AS TEXT),${bind(block)})>0`);
      // Shorter pieces are in almost every address. With 0x the text is the beginning of one; without it, any part. A hash is found by its beginning.
      const hex=/^(0x)?([0-9a-f]{4,64})$/.exec(typed);
      if(hex){
        const digits=hex[2],edge=(size:number,fill:string)=>Buffer.from(digits.padEnd(size,fill),'hex');
        any.push(`t.id IN (SELECT id FROM detail WHERE hash BETWEEN ${bind(edge(64,'0'))} AND ${bind(edge(64,'f'))})`);
        if(digits.length<=8)any.push(`instr(t.sel,${bind(typed)})>0`);
        if(digits.length<=40){
          const found=(hex[1]?db.query('SELECT id FROM who WHERE address BETWEEN ? AND ? LIMIT ?').all(edge(40,'0'),edge(40,'f'),MOST_FOUND):db.query('SELECT id FROM who WHERE instr(hex(address),?)>0 LIMIT ?').all(digits.toUpperCase(),MOST_FOUND)) as {id:number}[];
          any.push(marked(found.map(row=>row.id),PARTY,TOKEN));
          const coins=COINS.filter(coin=>hex[1]?coin.address.startsWith(typed):coin.address.includes(typed)).map(coin=>coin.address);if(coins.length)any.push(holding(coins));
        }
      }
      if(selectors.length)any.push(`t.sel IN (SELECT value FROM json_each(${bind(JSON.stringify(selectors))}))`);
      if(tokens.length)any.push(holding(tokens));
      if(parties.length)any.push(marked(idsOf(parties),PARTY));
      return any.length?`(${any.join(' OR ')})`:'0';
    };
    const parts=['t.id>=$lo AND t.id<$hi'],least=minimumUnits(filter);
    if(filter.result!=='all')parts.push(`t.ok=${filter.result==='ok'?1:0}`);
    if(filter.kinds.length)parts.push(`t.kind IN (${KIND_GROUPS.filter(group=>filter.kinds.includes(group.id)).flatMap(group=>group.kinds.map(kind=>KINDS.indexOf(kind))).join(',')})`);
    if(filter.token)parts.push(holding([filter.token]));
    if(least)parts.push(`t.${least.coin}>=${bind(least.units)}`);
    if(who)parts.push(marked(idsOf(who),PARTY));
    if(search?.text.trim())parts.push(searching(search));
    return {sql:parts.join(' AND '),args};
  };

  const tallies=new Map<string,Tally>();
  /** One tally for each question, the most recent ones kept. */
  const tallyOf=<T>(key:string)=>{
    const learnt=(db.query('SELECT COUNT(*) AS n FROM learnt').get() as {n:number}).n,old=tallies.get(key);tallies.delete(key);
    const own=old?.learnt===learnt?old:{learnt,stretches:new Map<number,unknown>()};tallies.set(key,own);
    while(tallies.size>MOST_TALLIES)tallies.delete(tallies.keys().next().value!);
    return own.stretches as Map<number,T|null>;
  };
  const breathe=()=>new Promise<void>(done=>setImmediate(done));
  /** Fills the finished stretches between two blocks. Newest first, and only those not counted before. */
  const fill=async<T extends {part:number}>(known:Map<number,unknown>,first:number,last:number,read:(lo:number,hi:number)=>T[],put:(row:T)=>void)=>{
    for(const part of known.keys())if(part<=first)known.delete(part);
    for(let part=last-1;part>first;part--){
      if(known.has(part))continue;
      let low=part;while(low-1>first&&part-low+1<turn&&!known.has(low-1))low--;
      if(closed)throw new Error('The record was closed.');
      const rows=read(low*SPAN,(part+1)*SPAN);for(let i=low;i<=part;i++)known.set(i,null);rows.forEach(put);
      part=low;await breathe();
    }
  };

  const countKinds=(lo:number,hi:number)=>db.query(`SELECT id/${SPAN} AS part,kind,COUNT(*) AS n FROM tx WHERE id>=? AND id<? GROUP BY part,kind`).all(lo,hi) as {part:number;kind:number;n:number}[];

  const page=async(query:RecordQuery):Promise<RecordPage|null>=>{
    const covered=coverageOf(db);if(!covered)return null;
    const {sql,args}=whereOf(query),low=covered.from*SPACE,high=(covered.to+1)*SPACE,first=Math.floor(covered.from/stretch),last=Math.floor(covered.to/stretch);
    const count=(lo:number,hi:number)=>db.query(`SELECT t.id/${SPAN} AS part,COUNT(*) AS n,iif(COUNT(*)<=${PAGE+1},group_concat(t.id),NULL) AS ids FROM tx t WHERE ${sql} GROUP BY part`).all({...args,$lo:lo,$hi:hi}) as {part:number;n:number;ids:string|null}[];
    const shape=(row:{n:number;ids:string|null}):Stretch=>({n:row.n,ids:row.ids===null?null:row.ids.split(',').map(Number).sort((a,b)=>b-a)});
    // The unfinished ends are counted every time.
    const own=tallyOf<Stretch>(JSON.stringify([sql,args])),kindTally=tallyOf<Map<number,number>>('kinds'),ends=new Map<number,Stretch>();
    await fill(own,first,last,count,row=>own.set(row.part,shape(row)));
    await fill(kindTally,first,last,countKinds,row=>{const item=kindTally.get(row.part)||new Map<number,number>();item.set(row.kind,row.n);kindTally.set(row.part,item);});
    if(closed)throw new Error('The record was closed.');
    return db.transaction(()=>{
      const edges=first===last?[[low,high]]:[[low,(first+1)*SPAN],[last*SPAN,high]];
      for(const [lo,hi] of edges)for(const row of count(lo,hi))ends.set(row.part,shape(row));
      const kinds:RecordPage['kinds']={};let total=0,matched=0;
      const addKind=(kind:number,n:number)=>{const group=KIND_GROUPS.find(item=>(item.kinds as readonly string[]).includes(KINDS[kind]))!;kinds[group.id]=(kinds[group.id]||0)+n;total+=n;};
      for(const [lo,hi] of edges)for(const {kind,n} of countKinds(lo,hi))addKind(kind,n);
      for(let part=first+1;part<last;part++){matched+=own.get(part)?.n||0;kindTally.get(part)?.forEach((n,kind)=>addKind(kind,n));}
      for(const item of ends.values())matched+=item.n;
      const ids:number[]=[],until=Math.min(high,query.before?Number(query.before):high);
      for(let part=Math.min(last,Math.floor(until/SPAN));part>=first&&ids.length<=PAGE;part--){
        const item=part===first||part===last?ends.get(part):own.get(part);if(!item)continue;
        const lo=Math.max(low,part*SPAN),hi=Math.min(until,(part+1)*SPAN),wanted=PAGE+1-ids.length;
        ids.push(...item.ids?item.ids.filter(id=>id<hi).slice(0,wanted):(db.query(`SELECT t.id FROM tx t WHERE ${sql} ORDER BY t.id DESC LIMIT ${wanted}`).all({...args,$lo:lo,$hi:hi}) as {id:number}[]).map(row=>row.id));
      }
      const addressOf=addressBook(db),one=db.query(`${ROW} WHERE t.id=?`),{methods,faces=()=>undefined}=query;
      const rows=ids.slice(0,PAGE).flatMap(id=>(one.get(id) as Row|null)||[]),known=methods(rows.flatMap(row=>row.sel||[])),faced=new Map<string,TokenMeta|undefined>();
      const face:Faces=token=>{if(!faced.has(token))faced.set(token,token===COINS[0].address?undefined:faces(token));return faced.get(token);};
      return {items:rows.map(row=>liveOf(row,addressOf,known,face)),next:ids.length>PAGE?String(ids[PAGE-1]):null,matched,total,kinds,
        coverage:{from:covered.from,to:covered.to,fromAt:new Date(covered.fromAt*1000).toISOString(),toAt:new Date(covered.toAt*1000).toISOString()}};
    })();
  };
  /** How many transactions were sent straight to each address between two moments, the second one left out. A whole day is read in short stretches. */
  const targets=async(fromAt:number,toAt:number):Promise<Map<string,number>>=>{
    const span=db.query('SELECT MIN(number) AS low,MAX(number) AS high FROM blocks WHERE at>=? AND at<?').get(fromAt,toAt) as {low:number|null;high:number|null},counts=new Map<number,number>(),found=new Map<string,number>();
    if(span.low===null||span.high===null)return found;
    const count=db.query('SELECT target,COUNT(*) AS n FROM detail WHERE id>=? AND id<? AND target IS NOT NULL GROUP BY target');
    for(let low=span.low;low<=span.high;low+=stretch){
      if(closed)throw new Error('The record was closed.');
      for(const {target,n} of count.all(low*SPACE,Math.min(low+stretch,span.high+1)*SPACE) as {target:number;n:number}[])counts.set(target,(counts.get(target)||0)+n);
      await breathe();
    }
    if(closed)throw new Error('The record was closed.');
    // An address may have been forgotten since its rows were counted.
    const one=db.query('SELECT address FROM who WHERE id=?');
    let done=0;for(const [target,n] of counts){
      if(done++%stretch===stretch-1){await breathe();if(closed)throw new Error('The record was closed.');}
      const row=one.get(target) as {address:Uint8Array}|null;if(row)found.set(hexOf(row.address),n);
    }
    return found;
  };
  /** The largest payment in USDC or EURC from one address to another between two moments, the second one left out. */
  const largest=async(fromAt:number,toAt:number):Promise<{hash:string;at:number;coin:'USDC'|'EURC';units:number}|null>=>{
    const span=db.query('SELECT MIN(number) AS low,MAX(number) AS high FROM blocks WHERE at>=? AND at<?').get(fromAt,toAt) as {low:number|null;high:number|null};if(span.low===null||span.high===null)return null;
    const top=db.query(`SELECT id,usdc,eurc FROM tx WHERE id>=? AND id<? AND ok=1 AND kind=${KINDS.indexOf('send')} AND max(usdc,eurc)>? ORDER BY max(usdc,eurc) DESC,id LIMIT 20`),one=db.query(`${ROW} WHERE t.id=?`);
    let best:{hash:string;at:number;coin:'USDC'|'EURC';units:number}|null=null;
    for(let low=span.low;low<=span.high;low+=stretch){
      if(closed)throw new Error('The record was closed.');
      db.transaction(()=>{for(const {id,usdc,eurc} of top.all(low*SPACE,Math.min(low+stretch,span.high!+1)*SPACE,best?.units??0) as {id:number;usdc:number;eurc:number}[]){
        const row=one.get(id) as Row|null;if(!row)continue;
        // Money that an address sends to itself is not a payment.
        if(describeTransaction(liveOf(row,addressBook(db),{},()=>undefined)).parts.some(part=>part.type==='amount'&&part.movement.from===part.movement.to))continue;
        best={hash:hexOf(row.hash),at:row.at,coin:eurc>usdc?'EURC':'USDC',units:Math.max(usdc,eurc)};break;
      }})();
      await breathe();
    }
    return best;
  };
  /** The transactions of the last seconds before the newest block, oldest first. */
  const recent=(seconds:number,methods:Names):LiveTx[]=>db.transaction(()=>{
    const span=db.query('SELECT MIN(number) AS low,MAX(number) AS high FROM blocks WHERE at>(SELECT at FROM blocks ORDER BY number DESC LIMIT 1)-?').get(seconds) as {low:number|null;high:number|null};
    if(span.low===null||span.high===null)return [];
    const rows=db.query(`${ROW} WHERE t.id>=? AND t.id<? ORDER BY t.id`).all(span.low*SPACE,(span.high+1)*SPACE) as Row[],addressOf=addressBook(db),known=methods(rows.flatMap(row=>row.sel||[]));
    return rows.map(row=>liveOf(row,addressOf,known,()=>undefined));
  })();
  /** How many transactions of the covered time name an address. */
  const countOf=(address:string):number=>{const covered=coverageOf(db),who=covered&&db.query('SELECT id FROM who WHERE address=?').get(bytes(address)) as {id:number}|null;return covered&&who?(db.query('SELECT COUNT(*) AS n FROM marks WHERE who=? AND role=? AND id>=?').get(who.id,PARTY,covered.from*SPACE) as {n:number}).n:0;};
  /** The transactions that name an address, after one moment and up to another, newest first; null when there are more than `most`. */
  const ownOf=(address:string,afterAt:number,toAt:number,most:number):LiveTx[]|null=>db.transaction(()=>{
    const covered=coverageOf(db),who=covered&&db.query('SELECT id FROM who WHERE address=?').get(bytes(address)) as {id:number}|null;if(!covered||!who)return [];
    const span=db.query('SELECT MIN(number) AS low,MAX(number) AS high FROM blocks WHERE at>? AND at<=? AND number>=?').get(afterAt,toAt,covered.from) as {low:number|null;high:number|null};if(span.low===null||span.high===null)return [];
    const ids=db.query('SELECT id FROM marks WHERE who=? AND role=? AND id>=? AND id<? ORDER BY id DESC LIMIT ?').all(who.id,PARTY,span.low*SPACE,(span.high+1)*SPACE,most+1) as {id:number}[];if(ids.length>most)return null;
    const one=db.query(`${ROW} WHERE t.id=?`),addressOf=addressBook(db);return ids.flatMap(({id})=>{const row=one.get(id) as Row|null;return row?[liveOf(row,addressOf,{},()=>undefined)]:[];});
  })();
  return {page,targets,largest,recent,countOf,ownOf,coverage:()=>coverageOf(db),close:()=>{closed=true;db.close();}};
}
