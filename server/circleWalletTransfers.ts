import {randomUUID} from 'node:crypto';
import type {Database} from 'bun:sqlite';
import {Blockchain,type CreateTransactionInput,type initiateUserControlledWalletsClient} from '@circle-fin/user-controlled-wallets';
import {createPublicClient,http,decodeEventLog,erc20Abi,isAddress,zeroAddress,parseUnits,formatUnits,type TransactionReceipt} from 'viem';
import {BRIDGE_NETWORK_FACTS} from '../src/bridge-networks';
import {CIRCLE_TRANSFER_USDC,CIRCLE_TRANSFER_LIMIT,type CircleTransferView} from '../src/circle-wallet-transfer';
import {CircleWalletError,type createCircleWalletService} from './circleWallets';

type Provider=ReturnType<typeof initiateUserControlledWalletsClient>;
type Access=Awaited<ReturnType<ReturnType<typeof createCircleWalletService>['transferAccess']>>;
type RecordRow=CircleTransferView&{owner:string;appId:string;circleUserId:string;session:string;fee:CreateTransactionInput['fee'];terminal:boolean};
const terminal=new Set(['COMPLETE','FAILED','DENIED','CANCELLED','EXPIRED']);
const decimal=(value:unknown,places:number)=>{if(typeof value!=='string'||value.length>70||!/^\d+(\.\d+)?$/.test(value)||((value.split('.')[1]||'').length>places))throw new CircleWalletError('Invalid amount or fee.');return parseUnits(value,places);};
export function validateCircleTransfer(destination:unknown,amount:unknown,source:string){
 if(typeof destination!=='string'||!isAddress(destination)||destination.toLowerCase()===zeroAddress||destination.toLowerCase()===source.toLowerCase())throw new CircleWalletError('Enter a different, valid EVM recipient address.');
 const raw=decimal(amount,6);if(raw<=0n||raw>parseUnits(CIRCLE_TRANSFER_LIMIT,6))throw new CircleWalletError('Test transfer amount must be greater than zero and at most 10 USDC.');return {destination:destination.toLowerCase(),amount:formatUnits(raw,6)};
}
export function verifyCircleTransferReceipt(receipt:TransactionReceipt,record:Pick<CircleTransferView,'sourceAddress'|'destinationAddress'|'amount'|'txHash'>){
 if(receipt.status!=='success'||receipt.transactionHash.toLowerCase()!==record.txHash?.toLowerCase()||receipt.from.toLowerCase()!==record.sourceAddress.toLowerCase())throw new CircleWalletError('Testnet receipt does not match this transfer.',502);
 let total=0n;for(const log of receipt.logs){if(log.address.toLowerCase()!==CIRCLE_TRANSFER_USDC)continue;try{const event=decodeEventLog({abi:erc20Abi,data:log.data,topics:log.topics});if(event.eventName==='Transfer'&&event.args.from.toLowerCase()===record.sourceAddress.toLowerCase()&&event.args.to.toLowerCase()===record.destinationAddress.toLowerCase())total+=event.args.value;}catch{/* Unrelated logs cannot establish payment evidence. */}}
 if(total!==parseUnits(record.amount,6))throw new CircleWalletError('Testnet USDC recipient or amount was not verified.',502);
}
export async function verifyCircleTestnetSettlement(record:CircleTransferView){
 if(!record.txHash||!/^0x[0-9a-f]{64}$/i.test(record.txHash))throw new CircleWalletError('Transaction hash is not yet available.',409);
 const fact=BRIDGE_NETWORK_FACTS.find(f=>f.id===5042002&&f.testnet)!;
 const rpc=createPublicClient({transport:http(fact.rpcs[0],{timeout:10000,retryCount:0})});if(await rpc.getChainId()!==5042002)throw new CircleWalletError('RPC did not confirm Arc Testnet.',502);
 const receipt=await rpc.getTransactionReceipt({hash:record.txHash as `0x${string}`});verifyCircleTransferReceipt(receipt,record);
 const block=await rpc.getBlock({blockNumber:receipt.blockNumber});if(block.hash!==receipt.blockHash)throw new CircleWalletError('Canonical testnet block could not be verified.',502);
}
export function createCircleWalletTransfers(db:Database,options:{appId:string;client:Provider;access:(owner:string,session:string,flowId:unknown,walletId:unknown)=>Promise<Access>;verify?:(record:CircleTransferView)=>Promise<void>;now?:()=>number}){
 const {client,appId}=options,now=options.now||Date.now,working=new Set<string>();
 db.run('CREATE TABLE IF NOT EXISTS circle_wallet_transfers(id TEXT PRIMARY KEY,owner TEXT NOT NULL,app_id TEXT NOT NULL,wallet_id TEXT NOT NULL,terminal INTEGER NOT NULL,data TEXT NOT NULL)');
 db.run('CREATE UNIQUE INDEX IF NOT EXISTS circle_wallet_one_open_transfer ON circle_wallet_transfers(owner,app_id,wallet_id) WHERE terminal=0');
 const view=(r:RecordRow):CircleTransferView=>({id:r.id,walletId:r.walletId,sourceAddress:r.sourceAddress,destinationAddress:r.destinationAddress,amount:r.amount,feeReserve:r.feeReserve,expiresAt:r.expiresAt,createdAt:r.createdAt,state:r.state,challengeId:r.challengeId,txHash:r.txHash,receiptVerified:r.receiptVerified});
 const save=(r:RecordRow)=>db.run('INSERT INTO circle_wallet_transfers VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET terminal=excluded.terminal,data=excluded.data',[r.id,r.owner,r.appId,r.walletId,r.terminal?1:0,JSON.stringify(r)]);
 function record(owner:string,id:unknown){const row=typeof id==='string'?db.query('SELECT data FROM circle_wallet_transfers WHERE id=? AND owner=? AND app_id=?').get(id,owner,appId) as {data:string}|null:null;if(!row)throw new CircleWalletError('Transfer not found.',404);return JSON.parse(row.data) as RecordRow;}
 async function authorize(owner:string,session:string,flowId:unknown,r:RecordRow){const a=await options.access(owner,session,flowId,r.walletId);if(a.circleUserId!==r.circleUserId||a.wallet.address.toLowerCase()!==r.sourceAddress.toLowerCase())throw new CircleWalletError('Transfer wallet identity changed.',403);return a;}
 async function exclusive<T>(id:string,run:()=>Promise<T>){if(working.has(id))throw new CircleWalletError('This transfer is already being checked.',409);working.add(id);try{return await run();}finally{working.delete(id);}}
 function available(a:Access){const balance=a.balances.find(b=>b.tokenAddress?.toLowerCase()===CIRCLE_TRANSFER_USDC)||a.balances.find(b=>b.isNative&&b.symbol==='USDC');if(!balance)throw new CircleWalletError('USDC balance is unavailable.');return decimal(balance.amount,18);}
 return {
  list(owner:string){return (db.query('SELECT data FROM circle_wallet_transfers WHERE owner=? AND app_id=? ORDER BY rowid DESC LIMIT 20').all(owner,appId) as {data:string}[]).map(r=>view(JSON.parse(r.data)));},
  async quote(owner:string,session:string,body:Record<string,unknown>){const a=await options.access(owner,session,body.flowId,body.walletId),input=validateCircleTransfer(body.destination,body.amount,a.wallet.address);
   const existing=db.query('SELECT data FROM circle_wallet_transfers WHERE owner=? AND app_id=? AND wallet_id=? AND terminal=0').get(owner,appId,a.wallet.id) as {data:string}|null;
   if(existing){const prior=JSON.parse(existing.data) as RecordRow;if(prior.state!=='QUOTED')throw new CircleWalletError('Finish or check the existing transfer before starting another.',409);prior.state='EXPIRED';prior.terminal=true;save(prior);}
   const fee=(await client.estimateTransferFee({userToken:a.userToken,walletId:a.wallet.id,destinationAddress:input.destination,amount:[input.amount],blockchain:Blockchain.ArcTestnet,tokenAddress:CIRCLE_TRANSFER_USDC})).data?.medium;
   if(!fee||!fee.gasLimit||!/^\d{1,9}$/.test(fee.gasLimit)||!fee.maxFee||fee.priorityFee===undefined)throw new CircleWalletError('A complete testnet fee estimate is unavailable.',502);
   const max=decimal(fee.maxFee,9),tip=decimal(fee.priorityFee,9),limit=BigInt(fee.gasLimit),reserve=max*limit;
   if(limit<=0n||max<=0n||tip>max||reserve>parseUnits('0.1',18))throw new CircleWalletError('Estimated fee exceeds the test pilot limit.',409);
   if(available(a)<parseUnits(input.amount,18)+reserve)throw new CircleWalletError('Insufficient test USDC for amount plus the maximum gas reserve.');
   const r:RecordRow={id:randomUUID(),owner,appId,circleUserId:a.circleUserId,session,walletId:a.wallet.id,sourceAddress:a.wallet.address,destinationAddress:input.destination,amount:input.amount,feeReserve:formatUnits(reserve,18),fee:{type:'absolute',config:{gasLimit:fee.gasLimit,maxFee:fee.maxFee,priorityFee:fee.priorityFee}},expiresAt:now()+90000,createdAt:new Date(now()).toISOString(),state:'QUOTED',challengeId:null,txHash:null,receiptVerified:false,terminal:false};
   try{save(r);}catch{throw new CircleWalletError('Another transfer was prepared. Reload the existing request.',409);}return view(r);
  },
  async challenge(owner:string,session:string,body:Record<string,unknown>){const initial=record(owner,body.id);return exclusive(initial.id,async()=>{let r=record(owner,body.id);const a=await authorize(owner,session,body.flowId,r);r=record(owner,body.id);if(body.accepted!==true)throw new CircleWalletError('Review and accept the exact test transfer first.');if(r.terminal)throw new CircleWalletError('This transfer is closed.',409);if(r.challengeId)return view(r);
   if(r.state==='QUOTED'&&(r.session!==session||r.expiresAt<=now()))throw new CircleWalletError('Fee quote expired. Review a new quote.',409);
   if(r.state==='REQUESTED'&&now()-Date.parse(r.createdAt)>10*60_000)throw new CircleWalletError('The original provider response is unresolved. Do not create another payment; request support to inspect it.',409);
   if(available(a)<parseUnits(r.amount,18)+decimal(r.feeReserve,18))throw new CircleWalletError('Insufficient test USDC for this transfer.');
   r.state='REQUESTED';save(r); // Persist fixed details/idempotency before contacting Circle; a timeout cannot create a new send.
   const response=await client.createTransaction({userToken:a.userToken,walletId:r.walletId,destinationAddress:r.destinationAddress,amounts:[r.amount],blockchain:Blockchain.ArcTestnet,tokenAddress:CIRCLE_TRANSFER_USDC,fee:r.fee,idempotencyKey:r.id,refId:r.id});const id=response.data?.challengeId;if(!id)throw new CircleWalletError('Approval response unavailable. Check the existing transfer.',502);r.challengeId=id;r.state='PENDING';save(r);return view(r);});
  },
  async status(owner:string,session:string,body:Record<string,unknown>){const initial=record(owner,body.id);return exclusive(initial.id,async()=>{const r=record(owner,body.id);if(r.terminal)return view(r);const a=await authorize(owner,session,body.flowId,r);if(!r.challengeId)return view(r);
   const c=(await client.getUserChallenge({userToken:a.userToken,challengeId:r.challengeId})).data?.challenge;if(c?.id!==r.challengeId||c.type!=='CREATE_TRANSACTION')throw new CircleWalletError('Transfer challenge could not be verified.',502);
   if(c.status==='FAILED'||c.status==='EXPIRED'){r.state=c.status;r.terminal=true;save(r);return view(r);}
   const ids=c.correlationIds||[];if(!ids.length)return view(r);if(ids.length!==1)throw new CircleWalletError('Unexpected transfer correlation.',502);
   const tx=(await client.getTransaction({userToken:a.userToken,id:ids[0]})).data?.transaction;
   if(!tx||tx.id!==ids[0]||tx.walletId!==r.walletId||tx.userId!==r.circleUserId||tx.blockchain!==Blockchain.ArcTestnet||tx.transactionType!=='OUTBOUND'||tx.sourceAddress?.toLowerCase()!==r.sourceAddress.toLowerCase()||tx.destinationAddress?.toLowerCase()!==r.destinationAddress||tx.refId!==r.id||tx.amounts?.length!==1||decimal(tx.amounts[0],6)!==parseUnits(r.amount,6)||!tx.tokenId)throw new CircleWalletError('Provider transaction does not match the reviewed transfer.',502);
   const token=(await client.getToken({id:tx.tokenId})).data?.token;if(token?.blockchain!==Blockchain.ArcTestnet||token.tokenAddress?.toLowerCase()!==CIRCLE_TRANSFER_USDC||token.decimals!==6)throw new CircleWalletError('Provider token is not canonical test USDC.',502);
   r.txHash=tx.txHash||null;r.state=tx.state==='COMPLETE'?'VERIFYING':tx.state;r.terminal=terminal.has(r.state);save(r);
   if(tx.state==='COMPLETE'){await (options.verify||verifyCircleTestnetSettlement)(view(r));r.receiptVerified=true;r.state='COMPLETE';r.terminal=true;save(r);}return view(r);});
  },
 };
}
