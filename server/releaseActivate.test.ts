import {afterEach,describe,expect,setDefaultTimeout,test} from 'bun:test';
import {spawn,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join,resolve,sep} from 'node:path';
import {createPackage} from '../scripts/release-plan';

const bash=[process.platform==='win32'?'C:/Program Files/Git/bin/bash.exe':'/bin/bash','/usr/bin/bash'].find(file=>existsSync(file));
const commit='0123456789abcdef0123456789abcdef01234567',release='20261222-100509-0123456',source=readFileSync(join(import.meta.dir,'../deploy/activate-release.sh'),'utf8').replaceAll('\r\n','\n');
// Git Bash starts processes slowly, so the cases of one test run side by side.
const folders:string[]=[];setDefaultTimeout(180_000);
afterEach(()=>{for(const folder of folders.splice(0)){const target=resolve(folder);if(!target.startsWith(resolve(tmpdir())+sep))throw new Error('Unsafe test cleanup');rmSync(target,{recursive:true,force:true});}});
const put=(root:string,path:string,value:string|Uint8Array)=>{mkdirSync(dirname(join(root,path)),{recursive:true});writeFileSync(join(root,path),value);};

/** Fakes of the server commands. Each one records its call; none of them reaches a real service. */
const fakes:Record<string,string>={
  id:'echo "${FAKE_UID:-0}"',flock:'exit "${FAKE_FLOCK:-0}"',chown:'exit 0',sleep:'exit 0',
  node:'if [ "$1" = -v ]; then echo "${FAKE_NODE:-v22.23.2}"; else exec "$REAL_NODE" "$@"; fi',
  npm:'echo "npm $*" >>"$CALLS"; [ "${FAKE_NPM:-0}" = 0 ] || exit 1; mkdir -p node_modules/express',
  df:'n=$(cat "$COUNT" 2>/dev/null || echo 0); echo $((n+1)) >"$COUNT"; a=${FAKE_AVAIL:-60000000}; [ "$n" -gt 0 ] && a=${FAKE_AVAIL_AFTER:-$a}; echo "Filesystem 1024-blocks Used Available Capacity Mounted"; echo "/dev/x 100000000 0 $a 1% /"',
  systemctl:`echo "systemctl $*" >>"$CALLS"
case "$1" in
  cat) exit "\${FAKE_UNITS:-0}";;
  start) [ "\${FAKE_BACKUP:-ok}" = ok ] || exit 1; [ "\${FAKE_BACKUP_FILE:-ok}" = ok ] && echo new >"$SERVER/shared/backups/refbridge-2026-12-22T10-06-00-000Z.db"; exit 0;;
  restart) [ "\${FAKE_RESTART:-ok}" = ok ] || exit 1;;
  is-active) [ "\${FAKE_ACTIVE:-ok}" = ok ] || { [ "\${FAKE_ACTIVE}" = old-only ] && [ ! -f "$SERVER/current/release.json" ]; };;
esac`,
  curl:`echo "curl $*" >>"$CALLS"
version=null; [ -f "$SERVER/current/release.json" ] && version=$(sed -n 's/.*"commit":"\\([0-9a-f]*\\)".*/"\\1"/p' "$SERVER/current/release.json")
case "\${FAKE_HEALTH:-ok}" in
  ok) echo "{\\"ok\\":true,\\"demoMode\\":false,\\"version\\":$version}";;
  stale) echo '{"ok":true,"demoMode":false,"version":null}';;
  demo-new) if [ "$version" = null ]; then d=false; else d=true; fi; echo "{\\"ok\\":true,\\"demoMode\\":$d,\\"version\\":$version}";;
  new-down) [ "$version" = null ] || exit 7; echo '{"ok":true,"demoMode":false}';;
  down) exit 7;;
esac`,
};
type Options={env?:Record<string,string>;shared?:string;files?:{path:string;data:Buffer}[];sha?:string;args?:string[];setup?:(root:string)=>void};
async function server(options:Options={}){
  const base=mkdtempSync(join(tmpdir(),'carpan-activate-'));folders.push(base);const upload=`tmp/carpan-release-${release}-0a1b2c3d`;
  const archive=createPackage(options.files??[{path:'release.json',data:Buffer.from(JSON.stringify({commit,shortCommit:commit.slice(0,7),builtAt:'2026-12-22T10:05:09.000Z'}))},{path:'dist/index.html',data:Buffer.from('<html>')},{path:'package-lock.json',data:Buffer.from('{}')},{path:'.bun-version',data:Buffer.from('1.4.2\n')}],new Date(0));
  put(base,'srv/releases/20261104-old/dist/index.html','old');put(base,'srv/releases/20261012-older/keep','x');put(base,'srv/shared/refbridge.db','db');put(base,'srv/shared/backups/refbridge-2026-12-21T00-30-00-000Z.db','old');
  put(base,'srv/shared/production.env',options.shared??'PORT=4301\nSECRET_VALUE=do-not-print\nADMIN_USER_IDS=user_secretadmin1,user_2\n');
  // The two fixed folders are the only edits: the script itself has no test switch that could be set on a server.
  put(base,`${upload}/activate-release.sh`,source.replace("readonly ROOT=/opt/carpan\n",'readonly ROOT="$SERVER"\n').replace("readonly UPLOADS=/var/tmp\n",'readonly UPLOADS="$TEST_UPLOADS"\n').replace("readonly BUN=/usr/local/bin/bun\n",'readonly BUN=bun\n').replace('attempt < 30','attempt < 2'));
  put(base,`${upload}/package.tar.gz`,archive);for(const [name,body] of Object.entries({...fakes,bun:'echo 1.4.2'}))put(base,`bin/${name}`,`#!/usr/bin/env bash\n${body}\n`);
  options.setup?.(base);
  const args=options.args??[release,commit,options.sha??createHash('sha256').update(archive).digest('hex')];
  put(base,'run.sh',`cd "$(dirname "$0")"; base=$(pwd -P); chmod +x bin/*; export PATH="$base/bin:$PATH" SERVER="$base/srv" TEST_UPLOADS="$base/tmp" CALLS="$base/calls" COUNT="$base/count"
[ -L srv/current ] || ln -s "$base/srv/releases/20261104-old" srv/current
bash "${upload}/activate-release.sh" "$@" </dev/null; code=$?; echo "live=$(basename "$(readlink -f srv/current)")"; ls -A srv | sort | sed 's/^/entry=/'; exit $code`);
  const child=spawn(bash!,[join(base,'run.sh').replaceAll('\\','/'),...args],{env:{...process.env,MSYS:'winsymlinks:sys',REAL_NODE:Bun.which('node')??'node',...options.env}});
  let output='';for(const stream of [child.stdout,child.stderr])stream.on('data',data=>{output+=data;});const code=await new Promise<number|null>(done=>child.on('close',done));
  return {code,output,live:/live=(.*)/.exec(output)?.[1],calls:existsSync(join(base,'calls'))?readFileSync(join(base,'calls'),'utf8').trim().split('\n'):[],releases:readdirSync(join(base,'srv/releases')).sort(),uploaded:existsSync(join(base,upload)),base};
}
const old=['20261012-older','20261104-old'];

describe.skipIf(!bash)('server activation script',()=>{
  test('installs, backs up, switches, restarts both services and proves the running commit',async()=>{
    const result=await server();expect(result.output).toContain('RELEASED');expect(result).toMatchObject({code:0,live:release,releases:[...old,release].sort(),uploaded:false});
    const at=(text:string)=>result.calls.findIndex(call=>call.startsWith(text));
    expect(result.calls[at('npm')]).toBe('npm ci --omit=dev --ignore-scripts --no-audit --no-fund');
    expect(at('npm')).toBeLessThan(at('systemctl start carpan-backup.service'));expect(at('systemctl start')).toBeLessThan(at('systemctl restart carpan-api carpan-indexer'));expect(at('systemctl restart')).toBeLessThan(at('curl'));
    expect(result.output).toContain('20261012-older');expect(result.output).not.toContain('secretadmin');expect(result.output).not.toContain('do-not-print');
    expect(result.output).not.toMatch(/entry=\.current/);
  });
  test('refuses before any change when a requirement is missing',async()=>{
    const cases:[string,Options][]=[
      ['root',{env:{FAKE_UID:'1000'}}],['Node 22',{env:{FAKE_NODE:'v20.11.0'}}],['Node 22',{env:{FAKE_NODE:'v24.1.0'}}],['Node 22',{env:{FAKE_NODE:'v22.1.0'}}],['Node 22',{env:{FAKE_NODE:'none'}}],
      ['ADMIN_USER_IDS',{shared:'PORT=4301\n'}],['ADMIN_USER_IDS',{shared:'ADMIN_USER_IDS=user_1\nADMIN_USER_IDS=\n'}],['ADMIN_USER_IDS',{shared:'ADMIN_USER_IDS=" , "\n'}],['ADMIN_USER_IDS',{shared:'#ADMIN_USER_IDS=user_1\n'}],
      ['disk',{env:{FAKE_AVAIL:'16500000'}}],['SHA-256',{sha:'f'.repeat(64)}],['another release',{env:{FAKE_FLOCK:'1'}}],['unit',{env:{FAKE_UNITS:'1'}}],
      ['arguments',{args:[release,commit]}],['arguments',{args:['x;id',commit,'a'.repeat(64)]}],['arguments',{args:['20261222-100509-fffffff',commit,'a'.repeat(64)]}],
    ];
    for(const [message,result] of await Promise.all(cases.map(async([message,options])=>[message,await server(options)] as const))){
      expect(result.output).toContain(message);expect(result).toMatchObject({code:10,live:'20261104-old',releases:old});
      expect(result.calls.filter(call=>/npm|start|restart/.test(call))).toEqual([]);expect(result.output).not.toContain('user_1');
    }
  });
  test('low disk lists the old releases and deletes none of them',async()=>{
    const result=await server({env:{FAKE_AVAIL:'15100000'}});expect(result.code).toBe(10);for(const name of old)expect(result.output).toContain(name);expect(result.releases).toEqual(old);
  });
  test('a failure before the switch removes only the new folder and leaves the services alone',async()=>{
    for(const result of await Promise.all(([{FAKE_NPM:'1'},{FAKE_AVAIL_AFTER:'14000000'},{FAKE_BACKUP:'fail'},{FAKE_BACKUP_FILE:'none'}] as Record<string,string>[]).map(env=>server({env})))){expect(result).toMatchObject({code:10,live:'20261104-old',releases:old});expect(result.calls.some(call=>call.includes('restart'))).toBe(false);
    }
    const wrong=await server({files:[{path:'release.json',data:Buffer.from(`{"commit":"${'f'.repeat(40)}"}`)},{path:'dist/index.html',data:Buffer.from('x')},{path:'package-lock.json',data:Buffer.from('{}')}]});expect(wrong).toMatchObject({code:10,releases:old});
    const escaping=await server({files:[{path:'release.json',data:Buffer.from(JSON.stringify({commit}))},...Array.from({length:3000},(_,i)=>({path:`a/${i}`,data:Buffer.alloc(0)})),{path:'../evil',data:Buffer.from('x')}]});expect(escaping).toMatchObject({code:10,releases:old});expect(escaping.output).toContain('unsafe path');
    const existing=await server({setup:base=>put(base,`srv/releases/${release}/keep`,'x')});expect(existing.code).toBe(10);expect(existsSync(join(existing.base,'srv/releases',release,'keep'))).toBe(true);
  });
  test('an unhealthy, demo, stale or crashing new version returns to the old one',async()=>{
    for(const result of await Promise.all(([{FAKE_HEALTH:'new-down'},{FAKE_HEALTH:'demo-new'},{FAKE_HEALTH:'stale'},{FAKE_ACTIVE:'old-only'}] as Record<string,string>[]).map(env=>server({env})))){expect(result.output).toContain('ROLLED BACK');expect(result).toMatchObject({code:20,live:'20261104-old',releases:[...old,release].sort()});
      expect(result.calls.filter(call=>call==='systemctl restart carpan-api carpan-indexer')).toHaveLength(2);
    }
  });
  test('a rollback that does not recover is reported as such, with the old link in place',async()=>{
    for(const result of await Promise.all(([{FAKE_HEALTH:'down'},{FAKE_RESTART:'fail'},{FAKE_ACTIVE:'none'}] as Record<string,string>[]).map(env=>server({env})))){expect(result.output).toContain('ROLLBACK FAILED');expect(result).toMatchObject({code:30,live:'20261104-old'});}
  });
  test('the script never touches nginx, prints no environment file and parses as bash',()=>{
    expect(source).not.toMatch(/nginx/i);expect(source).not.toMatch(/(?:cat|source|\.) +"?\$(?:ENV_FILE|ROOT\/shared)/);expect(source).toContain('set -euo pipefail');
    expect(spawnSync(bash!,['-n'],{input:source}).status).toBe(0);
  });
});
