import {expect,test} from 'bun:test';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {bridgeWalletChains} from '../src/bridge-networks';

const root=join(import.meta.dir,'..'),read=(file:string)=>readFileSync(join(root,file),'utf8').replaceAll('\r\n','\n');
const bare=(value:string)=>value.replace(/^\s*#.*$/gm,'');
const HEADERS='include /etc/nginx/snippets/carpan-security-headers.conf;',REPORT='include /etc/nginx/snippets/carpan-csp-report.conf;';
/** Brace matching is enough here: these files hold no braces inside quoted values except the JSON 429 body. */
function blocks(source:string,kind:string){
  const found:{name:string;body:string}[]=[],start=new RegExp(`^\\s*${kind}\\b([^{\\n]*)\\{`,'gm');let match;
  while((match=start.exec(source))){let depth=1,i=start.lastIndex;for(;depth&&i<source.length;i++)depth+=source[i]==='{'?1:source[i]==='}'?-1:0;found.push({name:match[1].trim(),body:source.slice(start.lastIndex,i-1)});}
  return found;
}
const https=bare(read('deploy/carpan.https.nginx.conf')),http=bare(read('deploy/carpan.nginx.conf')),headers=bare(read('deploy/carpan-security-headers.conf')),report=bare(read('deploy/carpan-csp-report.conf'));
const app=(source:string)=>blocks(source,'server').find(server=>/\bserver_name carpan\.app\b/.test(server.body)&&/\broot\b/.test(server.body))!.body;
const location=(body:string,name:string)=>blocks(body,'location').find(item=>item.name===name)!.body;

test('every app location that sets a header also keeps the shared security headers',()=>{
  for(const source of [https,http]){
    const body=app(source),locations=blocks(body,'location');let outside=body;for(const item of locations)outside=outside.replace(item.body,'');
    expect(outside).toContain(HEADERS);expect(locations.length).toBeGreaterThan(3);
    // nginx drops every inherited add_header as soon as a location declares one of its own.
    for(const item of locations)if(/\badd_header\b/.test(item.body)||item.body.includes(REPORT))expect(item.body).toContain(HEADERS);
  }
});

test('shared headers deny framing and send a one-day HSTS only over HTTPS',()=>{
  expect(headers).toContain('add_header X-Frame-Options DENY always;');
  expect(headers).toContain(`add_header Content-Security-Policy "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" always;`);
  expect(headers).toContain('add_header Strict-Transport-Security $carpan_hsts always;');
  for(const source of [https,http]){const map=blocks(source,'map').find(item=>item.name==='$scheme $carpan_hsts')!.body;expect(map).toMatch(/https\s+"max-age=86400";/);expect(map).toMatch(/default\s+"";/);}
  expect(https+http+headers).not.toContain('includeSubDomains');expect(https+http+headers).not.toContain('preload');
});

test('a header already chosen by the API is not repeated with another value',()=>{
  for(const source of [https,http])for(const [upstream,own,value] of [['referrer_policy','referrer_policy','strict-origin-when-cross-origin'],['x_content_type_options','nosniff','nosniff']]){
    const map=blocks(source,'map').find(item=>item.name===`$upstream_http_${upstream} $carpan_${own}`)!.body;
    expect(map).toMatch(new RegExp(`""\\s+${value};`));expect(map).toMatch(/default\s+"";/);
  }
  expect(headers).toContain('add_header Referrer-Policy $carpan_referrer_policy always;');expect(headers).toContain('add_header X-Content-Type-Options $carpan_nosniff always;');
  expect(location(app(https),'/api/')).not.toMatch(/add_header/);
});

test('every page route falls back to the uncached index and hashed assets stay immutable once',()=>{
  for(const source of [https,http]){
    const body=app(source);
    expect(location(body,'/')).toContain('try_files $uri /index.html;');
    expect(location(body,'= /index.html')).toContain('add_header Cache-Control "no-cache";');
    const assets=location(body,'/assets/');expect(assets).toContain('add_header Cache-Control "public, max-age=31536000, immutable";');expect(assets).not.toMatch(/\bexpires\b/);expect(assets).toContain('try_files $uri =404;');
    expect(body).toContain('gzip on;');expect(body).toContain('gzip_vary on;');
    const types=/gzip_types ([^;]+);/.exec(body)![1].split(/\s+/);for(const type of ['application/javascript','text/css','application/json','image/svg+xml'])expect(types).toContain(type);
  }
  expect(location(app(https),'= /index.html')).toContain(REPORT);
});

test('the city opens its own page, uncached, with the shared headers',()=>{
  for(const source of [https,http]){
    const city=location(app(source),'= /city');expect(city).toContain('try_files /city.html =404;');expect(city).toContain('add_header Cache-Control "no-cache";');expect(city).toContain(HEADERS);
    expect(location(app(source),'= /city/')).toContain('return 301 /city$is_args$args;');
  }
  expect(location(app(https),'= /city')).toContain(REPORT);
});

/** What nginx does with the query of the plain address. */
const homeOf=(source:string)=>{
  const map=blocks(source,'map').find(item=>item.name==='$args $carpan_home')!.body,other=/default\s+([^;]+);/.exec(map)![1],plain=/""\s+([^;]+);/.exec(map)![1],[,pattern,shared]=/"~([^"]+)"\s+([^;]+);/.exec(map)!;
  return (args:string)=>args===''?plain:new RegExp(pattern).test(args)?shared:other;
};
test('the plain address opens the city, a link with a task opens the Terminal',()=>{
  for(const source of [https,http]){
    const home=homeOf(source);
    // Social sites and campaigns add their own words to a link; those are not a task.
    for(const args of ['','utm_source=x','utm_source=x&utm_medium=y','fbclid=1','gclid=1','twclid=1','igshid=1','gad_source=1&gclid=2','gbraid=1','wbraid=1','msclkid=1','ref=producthunt','lang=tr','lang=en&utm_campaign=a'])expect([args,home(args)]).toEqual([args,'/welcome.html']);
    for(const args of ['login=1','login=1&next=%2Ffinance','projectId=p1&linkId=l1','to=0x1&amount=5','utm_source=x&login=1','login=1&lang=en','view=bridge','error=oauth_failed','building=0x1','tx=0x1','ref=x&login=1','x'])expect([args,home(args)]).toEqual([args,'/index.html']);
  }
});
test('the home page sets no cookie and keeps the shared headers',()=>{
  for(const source of [https,http]){
    // An older release has no welcome page; the Terminal opens then.
    const page=location(app(source),'= /');expect(page).toContain('try_files $carpan_home /index.html;');expect(page).toContain(HEADERS);expect(page).toContain('add_header Cache-Control "no-cache";');
    expect(source).not.toContain('Set-Cookie');expect(source).not.toContain('$cookie_');
  }
  expect(location(app(https),'= /')).toContain(REPORT);
});

test('only sign-in requests share the per-address limit, whatever their letter case',()=>{
  const map=blocks(https,'map').find(item=>item.name==='$uri $carpan_auth_key')!.body;expect(map).toMatch(/default\s+"";/);
  const pattern=/"~\*([^"]+)"\s+\$binary_remote_addr;/.exec(map)![1],match=new RegExp(pattern,'i');
  for(const path of ['/api/auth/status','/api/AUTH/wallet/challenge','/api/auth'])expect(match.test(path)).toBe(true);
  for(const path of ['/api/health','/api/authors','/api/ecosystem','/auth/status'])expect(match.test(path)).toBe(false);
  expect(https).toContain('limit_req_zone $carpan_auth_key zone=carpan_auth:10m rate=10r/s;');
  const api=location(app(https),'/api/');expect(api).toContain('limit_req zone=carpan_auth burst=40 nodelay;');expect(api).toContain('limit_req_status 429;');expect(api).toContain('proxy_pass http://127.0.0.1:4301/;');
});

test('the reported policy covers the inline theme script and every host the client reads',()=>{
  const policy=/add_header Content-Security-Policy-Report-Only "([^"]+)"/.exec(report)![1],directives=Object.fromEntries(policy.split(';').map(part=>part.trim().split(/\s+/)).map(([name,...values])=>[name,values]));
  const inline=[...read('index.html').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match=>`'sha256-${createHash('sha256').update(match[1]).digest('base64')}'`);
  expect(inline.length).toBeGreaterThan(0);for(const hash of inline)expect(directives['script-src']).toContain(hash);
  expect(directives['script-src']).not.toContain("'unsafe-inline'");expect(directives['default-src']).toEqual(["'self'"]);
  const origins=new Set([true,false].flatMap(testnet=>bridgeWalletChains(testnet)).flatMap(chain=>chain.rpcUrls.default.http.map(url=>new URL(url).origin)));
  expect(origins.size).toBeGreaterThan(40);for(const origin of origins)expect(directives['connect-src']).toContain(origin);
  for(const host of ['https://api.mainnet-beta.solana.com','https://api.devnet.solana.com','https://iris-api.circle.com','https://iris-api-sandbox.circle.com','https://gateway-api.circle.com','https://gateway-api-testnet.circle.com'])expect(directives['connect-src']).toContain(host);
  expect(directives['frame-src']).toContain('https://pw-auth.circle.com');expect(directives['style-src']).toContain('https://fonts.googleapis.com');expect(directives['font-src']).toContain('https://fonts.gstatic.com');
  // The nginx configuration parser rejects a single value near 4096 bytes.
  expect(policy.length).toBeLessThan(3900);
});
