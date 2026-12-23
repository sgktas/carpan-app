import {expect,test} from 'bun:test';
import type {LiveTx} from '../src/chain-explorer';
import {matchesSearch} from '../src/live-search';

const A='0x'+'a1'.repeat(20),B='0x'+'b2'.repeat(20),TOKEN='0x'+'c3'.repeat(20);
const tx:LiveTx={hash:'0x'+'d'.repeat(64),from:A,to:B,created:null,block:37755780,position:0,timestamp:null,ok:true,selector:'0x6ba4c138',method:'claimRewards',value:'0',fee:null,gasUsed:null,gasLimit:null,gasPrice:null,nonce:null,
  movements:[{from:A,to:B,token:TOKEN,symbol:'EURC',decimals:6,raw:'1',nftId:null,trusted:true}]};
const names={[B]:'PositionManager'};

test('search finds a transaction by every visible or known part of it',()=>{
  for(const query of [A,A.slice(0,8).toUpperCase().replace('0X','0x'),B,tx.hash.slice(0,12),'claimrewards','CLAIM','0x6ba4c138','37755780','37.755.780','37,755,780','eurc',TOKEN,'positionmanager',' eurc '])expect(matchesSearch(tx,names,query)).toBe(true);
});

test('search refuses what the transaction does not hold; an empty search takes everything',()=>{
  for(const query of ['usdt','0x999','377557801','burn'])expect(matchesSearch(tx,names,query)).toBe(false);
  expect(matchesSearch({...tx,movements:null,to:null,method:null,selector:null},{},'eurc')).toBe(false);
  expect(matchesSearch(tx,names,'  ')).toBe(true);
});
