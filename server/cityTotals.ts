const KEEP_MS=3600_000,RETRY_MS=1800_000,OLD_MS=86_400_000,PATIENCE_MS=2500;
type Entry={value:number|null;/** When the number was read. */at:number;/** When the source may be asked again. */next:number;running:Promise<void>|null};
/** An explorer that is still counting says 0, which is no total. */
const countIn=(answer:unknown):number|null=>{const raw=(answer as {transactions_count?:unknown}|null)?.transactions_count,text=typeof raw==='number'||typeof raw==='string'?String(raw):'';return /^[1-9]\d{0,14}$/.test(text)?Number(text):null;};

/** All transactions of an address, which the city's own record does not reach back to. The source has a daily allowance, so it is asked at most once an hour for each address. Whoever comes first after that waits a moment for the new number and otherwise gets the old one. Meant for a short, fixed list of addresses. */
export function createCityTotals({ask,clock=Date.now,patience=PATIENCE_MS}:{ask(address:string):Promise<unknown>;clock?:()=>number;patience?:number}):(address:string)=>Promise<number|null>{
  const entries=new Map<string,Entry>();
  const read=async(address:string,entry:Entry)=>{
    let value:number|null=null;try{value=countIn(await ask(address));}catch{/* Without a total the card tells the last 24 hours. */}
    const now=clock();if(value!==null){entry.value=value;entry.at=now;}entry.next=now+(value===null?RETRY_MS:KEEP_MS);entry.running=null;
  };
  return async address=>{
    let entry=entries.get(address);if(!entry)entries.set(address,entry={value:null,at:0,next:0,running:null});
    if(!entry.running&&clock()>=entry.next)entry.running=read(address,entry);
    const known=()=>entry.value!==null&&clock()-entry.at<OLD_MS?entry.value:null,fresh=()=>clock()-entry.at<KEEP_MS;
    if(!entry.running||known()!==null&&fresh())return known();
    let timer:ReturnType<typeof setTimeout>|undefined;await Promise.race([entry.running,new Promise(done=>{timer=setTimeout(done,patience);})]);clearTimeout(timer);return known();
  };
}
