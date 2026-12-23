import {explorerData,ExplorerError} from './chainExplorer';
import {discoveryPolicy,isStoredSource} from './explorerBudget';
import {alchemyArcBridgeLogs} from './alchemyFeeds';
import {ARC_BRIDGES} from '../src/arc-bridges';
import {bridgeFlowTotals,decodeBridgeFlow,type BridgeFlowSnapshot} from '../src/bridge-flow';

/** The home shows totals of hours, so its reader accepts older logs than the live bridge page. */
const CALM_MS=600_000;
/** Shared live snapshot of Arc CCTP flows: one provider read per section per live interval for all viewers.
 * When the explorer (PRO and public) cannot supply the TokenMessenger logs, the same events are read from
 * transaction receipts through Alchemy. */
export async function liveBridgeFlow(load:typeof explorerData=explorerData,backup:typeof alchemyArcBridgeLogs=alchemyArcBridgeLogs,calm=false):Promise<BridgeFlowSnapshot>{
 const policy=discoveryPolicy(),ttl=calm?Math.max(CALM_MS,policy.liveMs):policy.liveMs;
 const sections=[{name:'messenger',address:ARC_BRIDGES[0].address},{name:'transmitter',address:ARC_BRIDGES[1].address}] as const;
 const results=await Promise.allSettled(sections.map(s=>load('5042',{kind:'logs',address:s.address},false,ttl)));
 const [messenger,transmitter]=results;
 // Explorer failed or could only return stored logs: try the live Alchemy backup; stored logs stay the final fallback.
 if(messenger.status==='rejected'||isStoredSource(messenger.value.source)){
  let spare:Awaited<ReturnType<typeof alchemyArcBridgeLogs>>|null=null;
  try{spare=await backup();}catch{if(messenger.status==='rejected')throw messenger.reason instanceof ExplorerError?messenger.reason:new ExplorerError('Köprü akışı alınamadı.');}
  if(spare){const rows=decodeBridgeFlow(spare.messenger,spare.transmitter);
   return {rows,totals:bridgeFlowTotals(rows),fetchedAt:spare.fetchedAt,source:'Alchemy RPC (yedek) · Arc Mainnet',liveMs:Math.max(ttl,30000),mode:policy.mode,failed:[]};}
 }
 if(messenger.status==='rejected')throw new ExplorerError('Köprü akışı alınamadı.');
 // Without MessageReceived logs, inbound rows remain usable but their source network is unknown.
 const failed=transmitter.status==='rejected'?[{section:'transmitter',error:transmitter.reason instanceof Error?transmitter.reason.message:'Alınamadı'}]:[];
 const rows=decodeBridgeFlow(messenger.value.items,transmitter.status==='fulfilled'?transmitter.value.items:[]);
 const times=[messenger.value.fetchedAt,...(transmitter.status==='fulfilled'?[transmitter.value.fetchedAt]:[])].map(Date.parse).filter(Number.isFinite);
 return {rows,totals:bridgeFlowTotals(rows),fetchedAt:new Date(times.length?Math.min(...times):Date.now()).toISOString(),source:messenger.value.source,liveMs:ttl,mode:policy.mode,failed};
}
