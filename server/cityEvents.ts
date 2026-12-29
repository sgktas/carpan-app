import {ARC_BRIDGES} from '../src/arc-bridges';
import type {LiveTx,TxMovement} from '../src/chain-explorer';
import {AWAY_ROWS,type CityAway,type CityEvent,type CityOwn,type CitySum} from '../src/city/contract';
import {COINS,toldAmounts} from '../src/tx-filter';
import {describeTransaction,netResult} from '../src/tx-sentence';

type Money=Pick<CityEvent,'coin'|'units'>;
const ZERO=`0x${'0'.repeat(40)}`,BRIDGES=new Set<string>(ARC_BRIDGES.map(item=>item.address)),MONEY=COINS.filter(coin=>coin.key!=='btc'),NONE:Money={coin:null,units:0};
const larger=(usdc:number,eurc:number):Money=>!usdc&&!eurc?NONE:eurc>usdc?{coin:'EURC',units:eurc}:{coin:'USDC',units:usdc};

const unitsOf=(item:TxMovement,coin:typeof MONEY[number])=>{const units=BigInt(item.raw||0)/10n**BigInt(coin.raw-coin.places);return Number(units>BigInt(Number.MAX_SAFE_INTEGER)?Number.MAX_SAFE_INTEGER:units);};

/** The largest single movement of USDC and EURC that `side` lets through. */
function largest(tx:LiveTx,side:'from'|'to'):Money{
  const [usdc,eurc]=MONEY.map(coin=>(tx.movements||[]).reduce((most,item)=>{
    if(item.token!==coin.address||item[side]!==ZERO||item.nftId!==null||!item.raw)return most;
    return Math.max(most,unitsOf(item,coin));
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

/** The same transaction for the owner of an address, in small letters; null when it is not about them. Whoever only names an address, without moving USDC or EURC of it, tells its owner nothing. */
export function cityOwn(tx:LiveTx,address:string):CityOwn|null{
  const tell=(way:CityOwn['way'],{coin,units}:Money=NONE,other:string|null=null):CityOwn=>({hash:tx.hash,way,coin,units,other});
  const plain=!tx.selector&&!tx.method,[usdcCoin]=MONEY,moves:TxMovement[]=!tx.ok||!tx.to?[]:plain?[{from:tx.from,to:tx.to,token:usdcCoin.address,symbol:usdcCoin.key,decimals:usdcCoin.raw,raw:tx.value,nftId:null,trusted:true}]:tx.movements||[];
  const line=netResult(moves,address).lines.find(item=>item.address===address),gave=line?.gave??[],got=line?.got??[];
  // Something was exchanged when both sides hold something, whatever it is worth.
  if(!gave.length!==!got.length){
    const way=got.length?'in':'out',side=way==='in'?'to':'from',far=way==='in'?'from':'to',money=larger(...MONEY.map(coin=>Math.max(0,...(way==='in'?got:gave).filter(item=>item.token===coin.address).map(item=>unitsOf(item,coin)))) as [number,number]);
    if(money.units){const others=new Set(moves.filter(item=>item[side]===address&&MONEY.some(coin=>coin.address===item.token)).map(item=>item[far]));others.delete(address);const [other]=others;return tell(way,money,others.size===1&&other!==ZERO?other:null);}
  }
  return tx.from===address?tell('act'):null;
}

/** What came and what left while the owner was away, from their transactions, newest first. */
export function cityAway(txs:readonly LiveTx[],address:string,since:number|null):CityAway{
  const none=():CitySum=>({count:0,usdc:0,eurc:0}),away:CityAway={since,in:none(),out:none(),newest:[]};
  for(const tx of txs){
    const own=cityOwn(tx,address);if(!own||own.way==='act')continue;const {way,...told}=own,sum=away[way];
    sum.count++;sum[own.coin==='EURC'?'eurc':'usdc']+=own.units;if(way==='in'&&away.newest.length<AWAY_ROWS)away.newest.push({...told,at:Math.floor(Date.parse(tx.timestamp!)/1000)});
  }
  return away;
}
