import {expect,test} from 'bun:test';
import {formatPercent,lastFullDay} from '../src/number-format';

test('a percentage puts the sign where the language does',()=>{
  expect(formatPercent(0.5,'en-US')).toBe('0.5%');
  expect(formatPercent(1.84,'tr-TR',1)).toBe('%1,8');
});

test('the day in progress is never shown as a full day',()=>{
  const now=new Date('2026-12-22T20:00:00Z');
  expect(lastFullDay([{date:'2026-12-20',value:1},{date:'2026-12-21',value:209273}],now)).toEqual({date:'2026-12-21',value:209273});
  expect(lastFullDay([{date:'2026-12-22',value:9}],now)).toBeNull();
  // The chart may arrive newest first, and the day ends at midnight UTC.
  expect(lastFullDay([{date:'2026-12-22',value:9},{date:'2026-12-21',value:7},{date:'2026-12-20',value:1}],now)).toEqual({date:'2026-12-21',value:7});
  expect(lastFullDay([],now)).toBeNull();
});
