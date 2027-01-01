import type {Database} from 'bun:sqlite';
import type {CityBuilding} from '../src/city/contract';
import {relatedProjects} from './projectAddresses';

const ARC='https://docs.arc.io/arc/references/contract-addresses',UNISWAP='https://github.com/Uniswap/contracts/blob/main/deployments/5042.md';
/** Each address stands word for word in the project's own documents or repository. The order is the place in the city. */
export const FIXED:readonly {slot:number;address:string;name:string;source:string}[]=([
  ['0x3600000000000000000000000000000000000000','USDC',ARC],
  ['0x81d40f21f12a8f0e3252bccb954d722d4c464b64','Circle CCTP',ARC],
  ['0x77777777dcc4d5a8b6e418fd04d8997ef11000ee','Circle Gateway',ARC],
  ['0xbef5f6d51cb62b58e6a8f77868681825c6fe21c1','EURC',ARC],
  ['0xe2e5f173576b513d994073ccbdacbe027d43dfe6','StableFX',ARC],
  ['0x53bf6b0684ec7ef91e1387da3d1a1769bc5a6f77','Uniswap',UNISWAP],
  ['0x4fca4a51ab4f23a7447b3284fbd7d73289a89fb1','Uniswap',UNISWAP],
  ['0x5e023c31e1d3dcd08a1b3e8c96f6ef8aa8fcacd1','rhino.fi','https://docs.rhino.fi/general/contract-addresses'],
  ['0x5af5194b4b0909eb978e3cf1e25333852277f07d','Turnkey','https://github.com/tkhq/gas-station'],
  ['0x0000000071727de22e5e9d8baf0edac6f37da032','ERC-4337 EntryPoint','https://github.com/eth-infinitism/account-abstraction/releases/tag/v0.7.0'],
] as const).map(([address,name,source],slot)=>({slot,address,name,source}));
/** Names that the code itself carries, looked at one by one. Whoever deploys a contract picks its name, so none comes in by itself. */
export const CONTRACT_NAMES:Readonly<Record<string,string>>={
  '0xc1db5b459bbaf9aedb52e71937566856fee67c4a':'FundsManagement',
  '0x4445aacacc2de174b77b37eb27529ce0b36bc580':'PerpSettlement',
};

/** Projects without a place of their own in the city; whoever opens the building of one finds its name there. Each address stands word for word on the page given as its source, looked at on 1 January 2027. */
export const PROJECTS:Readonly<Record<string,{name:string;source:string}>>={
  '0x3b61fc789342b02ae9da3bcece910afaad40bf54':{name:'SocialPay',source:'https://github.com/Optimusjishu5/Arcsocialpay'},
  '0xa207bb7c8550311a5d255eb6f78207935f2e7523':{name:'Ordenfi',source:'https://ordenfi.xyz/docs/contracts'},
  '0x053bd67670f6c85facbdff65721ecfb5a3ef50a6':{name:'FlowFi',source:'https://github.com/sekuler/flowfi/blob/main/site-docs/technical/contract-addresses.md'},
  '0xb3401af65d38cc51caec2dac2d75cbc33525023d':{name:'Peach',source:'https://docs.peach.ag/documentation/arc/aggregator/contract-address'},
  '0xc78789b1c32df7dc2d92ce5795777ac5f3e0c1cb':{name:'AchSwap',source:'https://docs.achswap.app/technical/contract-addresses/'},
  '0x6fd8351b9596c1f0b2f2479bfa6a171cb3d0f410':{name:'UnitFlow',source:'https://docs.unitflow.finance/docs/dev/contracts'},
};

/** A name needs a source. An address that several projects claim stays without one. */
export function nameFor(db:Database,address:string):Pick<CityBuilding,'name'|'level'|'source'>{
  const fixed=FIXED.find(item=>item.address===address);if(fixed)return {name:fixed.name,level:'verified',source:fixed.source};
  const projects=relatedProjects(db,address,false) as {name:string;sourceUrl:string}[];
  if(projects.length===1)return {name:projects[0].name,level:'verified',source:projects[0].sourceUrl};
  const known=projects.length?undefined:PROJECTS[address];if(known)return {name:known.name,level:'verified',source:known.source};
  const own=projects.length?undefined:CONTRACT_NAMES[address];
  return own?{name:own,level:'contract',source:null}:{name:null,level:'address',source:null};
}
