import {expect,test} from 'bun:test';
import {compactAmount} from '../src/display-amount';

const en=(raw:string,decimals:number)=>compactAmount(raw,decimals,'en-US');

test('an 18-decimal tail is rounded for the table and kept whole for the title',()=>{
  expect(en('16079999999999999999',18)).toEqual({short:'16.08',full:'16.079999999999999999'});
  expect(compactAmount('16079999999999999999',18,'tr-TR')).toEqual({short:'16,08',full:'16,079999999999999999'});
});

test('a non-zero amount is never shown as zero',()=>{
  expect(en('100000000000',18)).toEqual({short:'<0.000001',full:'0.0000001'});
  expect(compactAmount('100000000000',18,'tr-TR').short).toBe('<0,000001');
  // Half a displayed unit would round up, but it is still below the smallest shown amount.
  expect(en('500000000000',18).short).toBe('<0.000001');
  expect(en('1',77).short).toBe('<0.000001');
  expect(en('1',6)).toEqual({short:'0.000001',full:'0.000001'});
  expect(en('0',18)).toEqual({short:'0',full:'0'});
});

test('below 1 keeps six decimals; larger amounts trade decimals for whole digits, never under two',()=>{
  expect(en('123456789012345678',18).short).toBe('0.123457');
  expect(en('16123456',6).short).toBe('16.123456');
  expect(en('123123456',6).short).toBe('123.12346');
  expect(en('1234567891',6).short).toBe('1,234.5679');
  expect(en('123456789012',6).short).toBe('123,456.79');
  expect(en('1234567899999',6).short).toBe('1,234,567.9');
  expect(compactAmount('1234567891',6,'tr-TR').short).toBe('1.234,5679');
});

test('rounding is half up and carries into the whole part',()=>{
  expect(en('1234567',7).short).toBe('0.123457');
  expect(en('1234565',7).short).toBe('0.123457');
  expect(en('1234564',7).short).toBe('0.123456');
  expect(en('9999999',7).short).toBe('1');
  expect(en('999999999999',9).short).toBe('1,000');
});

test('negative, whole-unit and very large raw amounts stay exact',()=>{
  expect(en('-16079999999999999999',18)).toEqual({short:'−16.08',full:'−16.079999999999999999'});
  expect(en('-1',18).short).toBe('>−0.000001');
  expect(en('1234567',0)).toEqual({short:'1,234,567',full:'1,234,567'});
  expect(en('9007199254740993',0).full).toBe('9,007,199,254,740,993');
  expect(en('1500000000000000000000000',24)).toEqual({short:'1.5',full:'1.5'});
  expect(en(String(2n**256n-1n),18).full).toBe('115,792,089,237,316,195,423,570,985,008,687,907,853,269,984,665,640,564,039,457.584007913129639935');
});

test('one malformed provider row cannot break the table',()=>{
  expect(en('abc',18)).toEqual({short:'—',full:'abc'});
  expect(en('1.5',18).short).toBe('—');
  expect(en('1',-1).short).toBe('—');
  expect(en('1',Number.NaN).short).toBe('—');
});
