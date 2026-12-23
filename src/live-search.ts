import type {LiveTx} from './chain-explorer';

/** True when the transaction holds the text anywhere a reader may know it from: parties, hash, method, block, token or a shown name. */
export function matchesSearch(tx:LiveTx,names:Record<string,string>,query:string):boolean{
  const text=query.trim().toLowerCase();if(!text)return true;
  // A block number may be pasted the way the screen writes it.
  const block=/^\d{1,3}([.,]\d{3})+$/.test(text)?text.replace(/[.,]/g,''):text;
  if(/^\d+$/.test(block)&&String(tx.block).includes(block))return true;
  const own=[tx.hash,tx.from,tx.to,tx.created,tx.method,tx.selector,names[tx.from],tx.to&&names[tx.to],...(tx.movements||[]).flatMap(item=>[item.symbol,item.token,item.from,item.to])];
  return own.some(value=>!!value&&value.toLowerCase().includes(text));
}
