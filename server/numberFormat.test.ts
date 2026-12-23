import {expect,test} from 'bun:test';
import {formatPercent,lastFullDay,readAmount} from '../src/number-format';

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

test('a typed amount is read the way the language writes it',()=>{
  for(const [text,out] of [['1000','1000'],['1.000','1000'],['1.234.567,5','1234567.5'],['0,25','0.25'],['0.25','0.25'],[' 12,5 ','12.5']])expect(readAmount(text,'tr-TR')).toBe(out);
  for(const [text,out] of [['1,000','1000'],['1,234,567.5','1234567.5'],['0.25','0.25'],['1.000','1.000']])expect(readAmount(text,'en-US')).toBe(out);
  for(const text of ['','abc','-5','1,2,3','1e5','0x10'])expect(readAmount(text,'tr-TR')).toBeNull();
});
