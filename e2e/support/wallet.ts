import type {Page} from '@playwright/test';

export const TEST_WALLET='0x1111111111111111111111111111111111111111';
/** A browser wallet that only answers reads. Every request to sign or send is written down and refused. */
export async function readOnlyWallet(page:Page):Promise<{signRequests:()=>Promise<string[]>}>{
  await page.addInitScript(address=>{
    // wagmi reconnects on load only to a wallet it has already met.
    localStorage.setItem('wagmi.injected.connected','true');localStorage.setItem('wagmi.recentConnectorId','"injected"');
    const asked:string[]=[],signing=['eth_sendTransaction','eth_sendRawTransaction','eth_signTransaction','eth_sign','personal_sign','eth_signTypedData','eth_signTypedData_v3','eth_signTypedData_v4','wallet_sendCalls'];
    let chain='0x13b2';
    const provider={isMetaMask:true,on(){return provider;},removeListener(){return provider;},async request({method,params}:{method:string;params?:unknown[]}){
      if(signing.includes(method)){asked.push(method);throw Object.assign(new Error('User rejected the request.'),{code:4001});}
      if(method==='eth_accounts'||method==='eth_requestAccounts')return [address];
      if(method==='eth_chainId')return chain;
      if(method==='net_version')return String(parseInt(chain,16));
      if(method==='wallet_switchEthereumChain'){chain=(params?.[0] as {chainId:string}).chainId;return null;}
      if(method==='wallet_addEthereumChain')return null;
      throw Object.assign(new Error(`${method} is not available`),{code:4200});
    }};
    Object.assign(window,{ethereum:provider,__signRequests:asked});
  },TEST_WALLET);
  return {signRequests:()=>page.evaluate(()=>(window as unknown as {__signRequests:string[]}).__signRequests)};
}
