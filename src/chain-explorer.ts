export type ExplorerNetwork={id:string;name:string;explorer:string;isTestnet:boolean|null;nativeSymbol:string;nativeDecimals:number};
export type NetworkDirectory={networks:ExplorerNetwork[];asOf:string;stale:boolean;proConfigured:boolean};
export const explorerKinds=['transfers','transactions','tokens','blocks','verified','address','counters','balances','internals','nfts','logs','balanceHistory','contract','tx','txLogs','txState','token','holders','stats','search','block','blockTransactions','blockInternals','txInternals','txTransfers','txTrace','tokenCounters','tokenInstances','nft','nftHolders','nftTransfers','nftCounters','nftCollections','balanceByDay','txStats','globalInternals','txChart','hotContracts','contractCounters','audits','indexing'] as const;
export type ExplorerKind=typeof explorerKinds[number];
export type ExplorerQuery={kind:ExplorerKind;address?:string;hash?:string;token?:string;block?:string;tokenId?:string;type?:string;q?:string;cursor?:string};
export type ExplorerRow={id:string;title:string;address:string|null;from:string|null;to:string|null;hash:string|null;token:string|null;symbol:string;raw:string|null;decimals:number|null;nftId:string|null;block:number|null;timestamp:string|null;status:string|null;data:Record<string,unknown>};
/** `methods` comes with Arc transactions: names of the bare four-byte codes among them, as far as they are known. */
export type ExplorerResult={network:ExplorerNetwork;kind:ExplorerKind;methods?:Record<string,string>;items:ExplorerRow[];detail:Record<string,unknown>|null;nextCursor:string|null;fetchedAt:string;source:string;cached?:boolean;page?:{offset:number;total:number;limit:number};policy?:{mode:string;arcMs:number;otherMs:number;pollMs:number;liveMs?:number}};
export type LiveSnapshot={network:ExplorerNetwork;blocks:ExplorerRow[];transactions:ExplorerRow[];stats:Record<string,unknown>|null;fetchedAt:string;source:string;liveMs:number;mode:string;failed:{section:string;error:string}[];
 /** Token movements by transaction hash for every transaction in `movementBlocks`; null = not read yet. `methods` maps a four-byte code to its name. */
 movements:Record<string,TxMovement[]>;movementBlocks:{from:number;to:number}|null;methods:Record<string,string>};
export type NetworkWatch={chainId:string;address:string;label:string;createdAt:string};
export function researchUrl(chain:string,address:string,extra=''){return chain==='5042'?`/arc/addresses/${address}${extra}`:`/arc?view=explorer&chain=${encodeURIComponent(chain)}&address=${encodeURIComponent(address)}`;}

/** A block with its neighbours, newest first. `movements` belongs to the block itself; null = not read. */
export type BlockAround={head:number|null;blocks:{number:number;timestamp:string|null;count:number;gasPercent:number|null}[];movements:Record<string,TxMovement[]>|null};

/** One token movement inside a transaction. `raw` is null for an NFT; `quantity` tells how many copies when it is not one. `trusted` is false when the token's name could mislead: it borrows a known asset's name or reads like part of the amount. */
export type TxMovement={from:string;to:string;token:string;symbol:string;decimals:number|null;raw:string|null;nftId:string|null;quantity?:string;trusted:boolean};
/** A transaction as the live screen reads it. `ok:null` = result not known yet; `movements:null` = not read, `[]` = read and none. */
export type LiveTx={hash:string;from:string;to:string|null;created:string|null;block:number;position:number|null;timestamp:string|null;ok:boolean|null;selector:string|null;method:string|null;value:string;fee:string|null;gasUsed:string|null;gasLimit:string|null;gasPrice:string|null;nonce:number|null;movements:TxMovement[]|null};
