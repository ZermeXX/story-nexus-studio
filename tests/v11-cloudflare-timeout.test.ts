import {test,expect} from 'bun:test';
import {rehearseHttp} from '../src/lib/v11/cloudflare-http.server';
test('mock observes actual timeout abort',async()=>{
 let aborted=false;
 await expect(rehearseHttp(async(_url,init)=>new Promise<Response>((_resolve,reject)=>{
 const signal=init.signal!;
 const abort=()=>{aborted=true;reject(new Error('MOCK_TIMEOUT'));};
 if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});
 }),'timeout')).rejects.toThrow('MOCK_TIMEOUT');
 expect(aborted).toBe(true);
},10000);
