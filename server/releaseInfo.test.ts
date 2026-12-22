import {afterEach,beforeEach,expect,test} from 'bun:test';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readReleaseInfo} from './releaseInfo';
let folder:string;
beforeEach(()=>{folder=mkdtempSync(join(tmpdir(),'carpan-release-'));});
afterEach(()=>{rmSync(folder,{recursive:true,force:true});});
const commit='0123456789abcdef0123456789abcdef01234567',builtAt='2026-12-22T10:20:30.000Z',none={version:null,builtAt:null};
const write=(value:unknown)=>writeFileSync(join(folder,'release.json'),typeof value==='string'?value:JSON.stringify(value));

test('release.json supplies the full commit and build time',()=>{
 write({commit,shortCommit:commit.slice(0,7),builtAt});expect(readReleaseInfo(folder)).toEqual({version:commit,builtAt});
});
test('a missing or malformed file never breaks startup and never reports half a release',()=>{
 expect(readReleaseInfo(folder)).toEqual(none);
 for(const value of ['','{','null','[]','"text"',{commit},{builtAt},{commit:'main',builtAt},{commit:7,builtAt},{commit:commit+'\n<script>',builtAt},{commit,builtAt:'yesterday'},{commit,builtAt:'2026-99-99T10:20:30Z'},{commit,builtAt:1}]){
  write(value);expect(readReleaseInfo(folder)).toEqual(none);
 }
});
