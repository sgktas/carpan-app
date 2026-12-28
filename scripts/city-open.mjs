/** Measures how fast Carpan City opens: a local production build, 50 megabit, an empty profile each time.
 *  node scripts/city-open.mjs [--runs 5] [--build] [--phone] [--json] [--files] [--size 1920x1080] [--settle 2.5]
 *  [--adapter 0,60281] picks another graphics card of a Windows computer; the second number is its AdapterLuid under HKLM\SOFTWARE\Microsoft\DirectX. */
import {execSync} from 'node:child_process';
import {createServer} from 'node:http';
import {existsSync,readFileSync} from 'node:fs';
import {extname} from 'node:path';
import {gzipSync} from 'node:zlib';
import {chromium} from '@playwright/test';

const has=name=>process.argv.includes(name),told=(name,other)=>has(name)?process.argv[process.argv.indexOf(name)+1]:other,[width,height]=told('--size','1440x860').split('x').map(Number),settle=Number(told('--settle','2.5')),runs=Number(process.argv[process.argv.indexOf('--runs')+1])||5,DIST='.local/e2e-dist';
if(has('--build')||!existsSync(`${DIST}/city.html`))execSync(`npx vite build --outDir ${DIST} --logLevel error`,{stdio:'inherit'});
const TYPES={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.woff2':'font/woff2','.svg':'image/svg+xml','.png':'image/png'},ZIPPED=['.js','.css','.json','.svg'];
const recording=JSON.parse(readFileSync('src/city/assets/recording.json','utf8')),answer=JSON.stringify({buildings:recording.buildings,counted:recording.counted,head:{block:recording.events.at(-1).block,at:recording.events.at(-1).at},age:0,events:recording.events.filter(event=>event.at>recording.events.at(-1).at-60)});
// Compressed like the real server: text yes, models and pictures no.
const files=new Map(),serve=name=>{if(!files.has(name)){const type=extname(name)||'.html',path=`${DIST}${name}`,raw=name==='/api/arc/city'?Buffer.from(answer):existsSync(path)?readFileSync(path):null,zip=raw&&(ZIPPED.includes(type)||name==='/api/arc/city');files.set(name,raw&&{body:zip?gzipSync(raw,{level:5}):raw,headers:{'Content-Type':name==='/api/arc/city'?TYPES['.json']:TYPES[type]??'application/octet-stream',...(zip?{'Content-Encoding':'gzip'}:{})}});}return files.get(name);};
const server=createServer((request,response)=>{const path=new URL(request.url,'http://x').pathname,found=serve(path==='/city'?'/city.html':path);if(!found)return response.writeHead(404).end();response.writeHead(200,{...found.headers,'Content-Length':found.body.length}).end(found.body);});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const browser=await chromium.launch({channel:'chrome',args:['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist','--disable-gpu-shader-disk-cache',...(has('--adapter')?[`--use-adapter-luid=${told('--adapter')}`]:[])]}),list=[];let card='';
try{
  for(let k=0;k<runs;k++){
    const context=await browser.newContext(has('--phone')?{viewport:{width:390,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true}:{viewport:{width,height}}),page=await context.newPage(),network=await context.newCDPSession(page);
    let bytes=0;const sizes=new Map(),names=new Map();await network.send('Network.enable');await network.send('Network.emulateNetworkConditions',{offline:false,latency:20,downloadThroughput:50e6/8,uploadThroughput:10e6/8});
    network.on('Network.requestWillBeSent',event=>names.set(event.requestId,event.request.url.split('/').pop()));network.on('Network.loadingFinished',event=>{bytes+=event.encodedDataLength;sizes.set(names.get(event.requestId),event.encodedDataLength);});
    await page.goto(`http://127.0.0.1:${server.address().port}/city`,{waitUntil:'commit'});await page.waitForFunction(()=>performance.getEntriesByName('city:moving').length,null,{timeout:60_000});
    const marks=await page.evaluate(()=>Object.fromEntries(performance.getEntriesByType('mark').filter(mark=>mark.name.startsWith('city:')).map(mark=>[mark.name.slice(5),Math.round(mark.startTime)])));
    await page.waitForTimeout(settle*1000);const more=await page.evaluate(async()=>{let n=0;const start=performance.now();await new Promise(done=>{const next=()=>{n++;if(performance.now()-start<2000)requestAnimationFrame(next);else done();};next();});const gl=document.querySelector('#city').getContext('webgl2'),info=gl?.getExtension('WEBGL_debug_renderer_info');return {fps:Math.round(n/2),card:info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):'none',level:window.__city.city?.level()};});
    card=more.card;list.push({...marks,bytes,fps:more.fps,level:more.level});if(!k&&has('--files'))console.log([...sizes].sort((a,b)=>b[1]-a[1]).map(([name,size])=>`${String(size).padStart(9)} ${name}`).join('\n'));await context.close();
  }
}finally{await browser.close();server.close();}
const median=name=>list.map(item=>item[name]??0).sort((a,b)=>a-b)[Math.floor(list.length/2)],result={card,runs,...Object.fromEntries(Object.keys(list[0]).map(name=>[name,median(name)]))};
if(/swiftshader|basic render|llvmpipe|software/i.test(card))console.log('Drawn without a graphics card: this measurement does not count.');
console.log(has('--json')?JSON.stringify({...result,list}):`${card}\nmedian of ${runs}: picture ${result.picture} ms, moving ${result.moving} ms, ${result.bytes.toLocaleString('en')} bytes, ${result.fps} frames/s, quality ${result.level}\n${Object.entries(result).filter(([name])=>!['card','runs','picture','moving','bytes','fps','level'].includes(name)).map(([name,value])=>`${name} ${value}`).join(', ')}`);
