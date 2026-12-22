import {afterAll,beforeAll,expect,test} from 'bun:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const folder=mkdtempSync(join(tmpdir(),'carpan-admin-access-'));
process.env.REFBRIDGE_DB_PATH=join(folder,'test.db');process.env.REFVOX_AUTH_MODE='live';process.env.NODE_ENV='test';
process.env.X_CLIENT_ID='';process.env.X_CLIENT_SECRET='';process.env.VITE_APP_URL='http://127.0.0.1:5173';
process.env.ADMIN_USER_IDS=' listed , retired ,,';delete process.env.HOST;
const {adminUserIds,isAdminUser,effectiveRole}=await import('./adminAccess');
const {app,HOST}=await import('./index'),{db}=await import('./sqliteDb'),{createSession}=await import('./auth');
let server:ReturnType<typeof app.listen>,base:string;
beforeAll(async()=>{
 const add=(id:string,role:string,demo=0,merged:string|null=null)=>db.run('INSERT INTO users(id,x_id,x_handle,x_display_name,role,is_demo,merged_into,created_at) VALUES(?,?,?,?,?,?,?,?)',[id,'access:'+id,id,id,role,demo,merged,new Date().toISOString()]);
 add('listed','user');add('stale','admin');add('plain','user');add('survivor','user');add('retired','admin',0,'survivor');add('fixture','admin',1);
 server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));
 const info=server.address();if(!info||typeof info==='string')throw Error('No test port');base=`http://127.0.0.1:${info.port}`;
});
afterAll(async()=>{delete process.env.ADMIN_USER_IDS;await new Promise<void>(resolve=>server.close(()=>resolve()));db.close();rmSync(folder,{recursive:true,force:true});});
const get=(path:string,id:string)=>fetch(base+path,{headers:{cookie:`refbridge_session=${createSession(id,'wallet')}`}});

test('the allowlist is trimmed, exact and read again on every call',()=>{
 expect([...adminUserIds(' a, b ,,a')]).toEqual(['a','b']);expect(adminUserIds('').size).toBe(0);
 expect(isAdminUser('listed')).toBe(true);expect(isAdminUser('Listed')).toBe(false);expect(isAdminUser('')).toBe(false);
 const saved=process.env.ADMIN_USER_IDS;
 try{
  process.env.ADMIN_USER_IDS='plain';expect(isAdminUser('listed')).toBe(false);expect(isAdminUser('plain')).toBe(true);
  delete process.env.ADMIN_USER_IDS;expect(adminUserIds().size).toBe(0);expect(isAdminUser('plain')).toBe(false);
 }finally{process.env.ADMIN_USER_IDS=saved;}
});

test('a stored role grants access only to fixture rows in fixture mode',()=>{
 expect(effectiveRole({id:'stale',role:'admin',is_demo:0},false)).toBe('user');
 expect(effectiveRole({id:'fixture',role:'admin',is_demo:1},false)).toBe('user');
 expect(effectiveRole({id:'fixture',role:'admin',is_demo:1},true)).toBe('admin');
 expect(effectiveRole({id:'stale',role:'admin',is_demo:0},true)).toBe('user');
 expect(effectiveRole({id:'listed',role:'user',is_demo:0},false)).toBe('admin');
});

test('admin routes follow the allowlist, never users.role',async()=>{
 for(const path of ['/admin/users','/admin/stats','/admin/usage','/admin/logs']){
  expect((await get(path,'listed')).status).toBe(200);
  expect((await get(path,'stale')).status).toBe(403);expect((await get(path,'plain')).status).toBe(403);
 }
 const rows=await(await get('/admin/users','listed')).json() as {id:string;role:string}[],roles=Object.fromEntries(rows.map(row=>[row.id,row.role]));
 expect(roles).toMatchObject({listed:'admin',stale:'user',plain:'user',survivor:'user'});expect(roles.fixture).toBeUndefined();
});

test('session responses report the effective role',async()=>{
 for(const [id,role] of [['listed','admin'],['stale','user'],['plain','user']])for(const path of ['/auth/status','/auth/me'])
  expect((await(await get(path,id)).json() as {user:{role:string}}).user.role).toBe(role);
});

test('a listed account that was retired by a merge gives nothing to itself or its surviving account',async()=>{
 expect((await get('/admin/users','retired')).status).toBe(401);
 expect((await get('/admin/users','survivor')).status).toBe(403);
});

test('removing an account from the list ends its access without touching the session',async()=>{
 const cookie=`refbridge_session=${createSession('listed','wallet')}`,read=(path:string)=>fetch(base+path,{headers:{cookie}}),saved=process.env.ADMIN_USER_IDS;
 try{
  process.env.ADMIN_USER_IDS='';expect((await read('/admin/stats')).status).toBe(403);
  expect(await(await read('/auth/status')).json()).toMatchObject({authenticated:true,user:{role:'user'}});
 }finally{process.env.ADMIN_USER_IDS=saved;}
 expect((await read('/admin/stats')).status).toBe(200);
});

test('a browser still holding a pre-fix, 1000x longer cookie is simply signed out when the stored session ends',async()=>{
 const token=createSession('plain','wallet'),cookie=`refbridge_session=${token}`;
 db.run("UPDATE sessions SET expires_at='2020-01-01T00:00:00.000Z' WHERE user_id='plain'");
 const status=await fetch(base+'/auth/status',{headers:{cookie}});expect(status.status).toBe(200);
 expect(await status.json()).toMatchObject({authenticated:false,user:null,session:null});
});

test('health reports the release fields and the API listens on this computer by default',async()=>{
 const body=await(await fetch(base+'/health')).json() as Record<string,unknown>;
 expect(Object.keys(body).sort()).toEqual(['builtAt','demoMode','ok','ts','version']);expect(body).toMatchObject({ok:true,demoMode:false});
 expect(HOST).toBe('127.0.0.1');
});
