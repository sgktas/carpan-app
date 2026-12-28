import {ARC_BRIDGES} from '../src/arc-bridges';
import type {LiveTx} from '../src/chain-explorer';
import type {CityEvent} from '../src/city/contract';
import {COINS,toldAmounts} from '../src/tx-filter';
import {describeTransaction} from '../src/tx-sentence';

type Money=Pick<CityEvent,'coin'|'units'>;
const ZERO=`0x${'0'.repeat(40)}`,BRIDGES=new Set<string>(ARC_BRIDGES.map(item=>item.address)),MONEY=COINS.filter(coin=>coin.key!=='btc'),NONE:Money={coin:null,units:0};
const larger=(usdc:number,eurc:number):Money=>!usdc&&!eurc?NONE:eurc>usdc?{coin:'EURC',units:eurc}:{coin:'USDC',units:usdc};

/** The largest single movement of USDC and EURC that `side` lets through. */
function largest(tx:LiveTx,side:'from'|'to'):Money{
  const [usdc,eurc]=MONEY.map(coin=>(tx.movements||[]).reduce((most,item)=>{
    if(item.token!==coin.address||item[side]!==ZERO||item.nftId!==null||!item.raw)return most;
    const units=BigInt(item.raw)/10n**BigInt(coin.raw-coin.places);return Math.max(most,Number(units>BigInt(Number.MAX_SAFE_INTEGER)?Number.MAX_SAFE_INTEGER:units));
  },0));
  return larger(usdc,eurc);
}

/** One transaction in the city's words. Only USDC and EURC are money here: any other token may carry a borrowed name. */
export function cityEvent(tx:LiveTx):CityEvent{
  const tell=(say:CityEvent['say'],{coin,units}:Money=NONE):CityEvent=>({hash:tx.hash,block:tx.block,at:tx.timestamp?Math.floor(Date.parse(tx.timestamp)/1000):0,say,coin,units,to:tx.to||tx.created});
  if(tx.ok===false)return tell('failed');
  if(tx.ok===null)return tell('unread');
  const sentence=describeTransaction(tx),amounts=toldAmounts(tx,sentence),told=larger(amounts.usdc,amounts.eurc);
  if(tx.to&&BRIDGES.has(tx.to)||sentence.kind==='bridge'){
    // Money that is made here has arrived; money that is destroyed here has left.
    const arrived=largest(tx,'from'),left=largest(tx,'to');
    return arrived.units&&!left.units?tell('in',arrived):left.units&&!arrived.units?tell('out',left):tell('bridge',told);
  }
  if(sentence.kind==='swap'||sentence.kind==='approve'||sentence.kind==='create')return tell(sentence.kind,told);
  if(sentence.kind==='deposit'||sentence.kind==='liquidity')return tell('pool',told);
  return told.units?tell(sentence.kind==='send'?'sent':'moved',told):tell('app');
}
