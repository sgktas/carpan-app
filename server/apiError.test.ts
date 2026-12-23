import {afterEach,expect,test} from 'bun:test';
import {api,ApiError} from '../src/api';

const real=globalThis.fetch;
afterEach(()=>{globalThis.fetch=real;});
const answering=(status:number,body:string)=>{globalThis.fetch=(async()=>new Response(body,{status})) as unknown as typeof fetch;};

test('a refused request tells its status and keeps its message',async()=>{
  answering(404,'{"error":"Kayıt bulunamadı."}');
  const error=await api.arcAlerts().catch(e=>e);
  expect(error).toBeInstanceOf(ApiError);expect(error).toBeInstanceOf(Error);expect(error.status).toBe(404);
  answering(503,'<html>');
  expect(await api.arcAlerts().catch(e=>e.status)).toBe(503);
});
