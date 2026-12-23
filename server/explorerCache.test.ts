import {afterEach,expect,test} from 'bun:test';
import {explorerData} from './chainExplorer';

const original=globalThis.fetch;
afterEach(()=>{globalThis.fetch=original;});

test('a live reader is not served what a calm reader accepted a moment ago',async()=>{
  let reads=0;
  globalThis.fetch=(async(input:RequestInfo|URL)=>{
    const url=String(input instanceof Request?input.url:input);
    if(url.includes('/logs'))reads++;
    return Response.json(url.includes('/logs')?{items:[],next_page_params:null}:{});
  }) as typeof fetch;
  const logs={kind:'logs',address:'0x'+'4e'.repeat(20)} as const;
  await explorerData('5042',logs,false,600_000);await explorerData('5042',logs,false,600_000);expect(reads).toBe(1);
  await explorerData('5042',logs,false,5_000);expect(reads).toBe(2);
});
