import {expect,test} from 'bun:test';
import {createGovernor} from '../src/city/quality';

/** Every answer other than "keep" during `seconds` at one speed. */
const run=(governor:ReturnType<typeof createGovernor>,fps:number,seconds:number)=>[...Array(Math.round(fps*seconds))].map(()=>governor.frame(1/fps)).filter(answer=>answer!=='keep');

test('one slow second lowers the quality, one slow frame does not',()=>{
  expect(run(createGovernor(0),30,1.1)).toEqual([]);expect(run(createGovernor(0),30,1.3)).toEqual(['lower']);
  const governor=createGovernor(0);run(governor,60,5);expect(governor.frame(.4)).toBe('keep');expect(run(governor,60,10)).toEqual([]);
  // Every step needs its own slow second, and there are only three.
  expect(run(createGovernor(0),25,30)).toEqual(['lower','lower','lower']);
});
test('below 20 frames at the lowest quality for five seconds gives up',()=>{
  expect(run(createGovernor(3),19,4.8)).toEqual([]);expect(run(createGovernor(3),19,5.2)[0]).toBe('give-up');expect(run(createGovernor(3),21,60)).toEqual([]);
  // A better quality first tries the lower ones.
  expect(run(createGovernor(0),10,4)).toEqual(['lower','lower','lower']);
});
test('a hidden tab is not a slow device',()=>{
  const governor=createGovernor(3);for(let k=0;k<100;k++)expect(governor.frame(.6)).toBe('keep');expect(createGovernor(0).frame(180)).toBe('keep');
});
