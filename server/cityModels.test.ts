import {expect,test} from 'bun:test';
import {readFileSync} from 'node:fs';
import {inflateRawSync} from 'node:zlib';
import {unpack,type Packed} from '../src/city/scene/models';

const file=(name:string)=>new URL(`../src/city/assets/${name}`,import.meta.url),packed=JSON.parse(readFileSync(file('models.json'),'utf8')) as Packed,bytes=new Uint8Array(inflateRawSync(readFileSync(file('models.bin'))));
test('every model opens whole: no corner is missing and no direction is broken',()=>{
  const names=Object.keys(packed.mesh),raw=unpack(bytes,packed);expect(names.length).toBeGreaterThan(40);expect(packed.streams.reduce((a,b)=>a+b,0)).toBe(bytes.length);
  for(const name of names){
    const {p,n,u,c,x}=raw(name),count=p.length/3,used=new Set(x);let long=0,far=0;
    expect(used.size).toBe(count);expect(Math.max(...used)).toBe(count-1);expect([u.length/2,c.length/3,n.length/3]).toEqual([count,count,count]);
    for(let i=0;i<count;i++)long=Math.max(long,Math.abs(Math.hypot(n[i*3],n[i*3+1],n[i*3+2])-1));for(const v of p)far=Math.max(far,Math.abs(v));
    expect(long).toBeLessThan(1e-5);expect(far).toBeGreaterThan(0);expect(far).toBeLessThan(60);expect(p.every(Number.isFinite)&&u.every(Number.isFinite)).toBe(true);
  }
});
test('a car has the size of a car',()=>{
  const {p}=unpack(bytes,packed)('sedan_hi'),size=[0,1,2].map(k=>{let a=1e9,b=-1e9;for(let i=k;i<p.length;i+=3){a=Math.min(a,p[i]);b=Math.max(b,p[i]);}return b-a;});
  expect(Math.max(...size)/Math.min(...size)).toBeGreaterThan(2);expect(Math.max(...size)/Math.min(...size)).toBeLessThan(5);
});
test('the models stay small',()=>{expect(readFileSync(file('models.bin')).length).toBeLessThan(700_000);});
