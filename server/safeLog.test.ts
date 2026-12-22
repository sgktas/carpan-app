import {expect,test} from 'bun:test';
import {createPublicClient,http,HttpRequestError,WebSocketRequestError} from 'viem';
import {safeError} from './safeLog';
const key='SeCrEtKeY123';
const clean=(value:unknown,host?:string)=>{const text=safeError(value);expect(typeof text).toBe('string');expect(text).not.toContain(key);expect(text).not.toMatch(/[\r\n]/);if(host)expect(text).toContain(host);return text;};

test('keys in the path, query, fragment or user info of any URL are removed and the host stays',()=>{
 for(const url of [`https://rpc.example/v2/${key}`,`https://rpc.example/?apikey=${key}`,`https://rpc.example?key=${key}`,`https://user:${key}@rpc.example/v1`,`https://${key}@rpc.example`,`https://rpc.example/#${key}`,
  `wss://rpc.example/ws/${key}`,`WSS://RPC.example:8443/${key}`,`HTTPS://rpc.example/a'b)c,(${key})]`,`https:\\/\\/rpc.example\\/v2\\/${key}`,`https%3A%2F%2Frpc.example%2Fv2%2F${key}`,`https://a:b@c:${key}@rpc.example/x`]){
  const text=clean(new Error(`Request to ${url} failed`));expect(text.toLowerCase()).toContain('rpc.example');expect(text).toContain('failed');
  clean(url);clean({message:`"url":"${url}"`});
 }
 expect(clean(new Error(`https://user:pa/${key}@rpc.example/x`))).not.toContain('user:pa');
 expect(clean(`one https://a.example/${key} two https://b.example/${key}`)).toBe('one a.example two b.example');
 expect(clean(`http://[2001:db8::1]:8545/${key}`)).toBe('[2001:db8::1]');
});

test('real viem HTTP and WebSocket errors stay useful without the endpoint secret',()=>{
 const url=`https://rpc.example/v2/${key}?token=${key}`,body={method:'eth_blockNumber'};
 const text=clean(new HttpRequestError({url,body,status:429,details:`Too many requests for ${url}`,cause:new Error(`fetch ${url}`)}),'rpc.example');
 expect(text).toContain('HttpRequestError');expect(text).toContain('429');
 clean(new WebSocketRequestError({url:`wss://rpc.example/${key}`,body,details:`closed wss://rpc.example/${key}`}),'rpc.example');
});

test('a failing viem client does not leak its configured endpoint',async()=>{
 const fetchFn=async()=>{throw new TypeError(`fetch failed: https://rpc.example/v2/${key}`);};
 const client=createPublicClient({transport:http(`https://user:${key}@rpc.example/v2/${key}`,{retryCount:0,fetchFn})});
 const error=await client.getBlockNumber().then(()=>null,reason=>reason);expect(error).toBeTruthy();clean(error,'rpc.example');
});

test('shortMessage, details, metaMessages and the whole cause chain are cleaned',()=>{
 const url=`wss://node.example/${key}`,deep=Object.assign(new Error('outer'),{shortMessage:`short ${url}`,details:`details ${url}`,metaMessages:[`URL: ${url}`,null],
  cause:Object.assign(new Error(`middle ${url}`),{code:'SERVER_ERROR',cause:{message:`inner ${url}`,cause:`last ${url}`}})});
 const text=clean(deep,'node.example');for(const part of ['outer','short','details','middle','SERVER_ERROR','inner','last'])expect(text).toContain(part);
 clean(new AggregateError([new Error(`first ${url}`),`second ${url}`],'all failed'),'node.example');
 clean({type:'error',error:new Error(url)},'node.example'); // WebSocket ErrorEvent shape.
 clean({reason:'bad response',info:{requestUrl:url,responseStatus:'401'}}); // ethers keeps the URL in info.
});

test('unusual values never throw, loop, forge log lines or flood the log',()=>{
 for(const value of [undefined,null,'',0,false,Symbol('x'),{},[],()=>1])expect(safeError(value).length).toBeGreaterThan(0);
 const loop=new Error('loop') as Error&{cause:unknown};loop.cause=loop;expect(safeError(loop)).toBe('Error: loop');
 expect(clean(new Error('one\r\n[Carpan] forged\u2028line'))).toBe('Error: one [Carpan] forged line');
 const hostile={get message(){throw Error('getter');},get cause(){throw Error('getter');}};expect(safeError(hostile).length).toBeGreaterThan(0);
 const started=performance.now(),large=clean(new Error('a'.repeat(400_000)+` https://rpc.example/${key}`));
 expect(large.length).toBeLessThanOrEqual(2001);expect(performance.now()-started).toBeLessThan(1000);
});
