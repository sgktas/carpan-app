import {expect,test} from 'bun:test';
import {releaseLabel} from '../src/release-label';

const commit='0123456789abcdef0123456789abcdef01234567';
test('the footer names the short commit and the build day in the reader’s language',()=>{
  expect(releaseLabel(commit,'2026-12-22T21:30:00.000Z','en-US')).toEqual({commit:'0123456',date:'Dec 22, 2026'});
  expect(releaseLabel(commit,'2026-12-22T21:30:00.000Z','tr-TR')).toEqual({commit:'0123456',date:'22 Ara 2026'});
});
test('a build without complete release data shows nothing',()=>{
  for(const [c,b] of [[undefined,undefined],[commit,undefined],[undefined,'2026-12-22T00:00:00Z'],['','2026-12-22T00:00:00Z'],[commit,'not a date'],['main','2026-12-22T00:00:00Z']])expect(releaseLabel(c,b,'en-US')).toBeNull();
});
