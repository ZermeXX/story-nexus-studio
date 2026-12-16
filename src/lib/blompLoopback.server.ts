import {createServer,type Server} from 'node:http';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {BlompMockLedger} from './blompMockLedger.server';
import {DurableMultipartMock,uploadRecoverableMock,newRecoveryOwner} from './blompRecovery.server';

// Dedicated test harness only. Never mounted by server.ts. No cloud credentials.
export async function startBlompLoopbackMock(o:{ledger:BlompMockLedger;adapter:DurableMultipartMock;html:string;script:string;owner?:string}){
 const owner=o.owner??newRecoveryOwner();
 const gateway=randomBytes(32).toString('hex'),session=randomBytes(32).toString('hex');
 let origin='',busy=false;
 const pending=new Set<Promise<void>>();
 const server=createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob: data:; font-src 'self' data:; frame-src 'none'; form-action 'self'; object-src 'none'; base-uri 'self'; worker-src 'none'");
  res.setHeader('X-Content-Type-Options','nosniff');
  const reply=(status:number,value:unknown)=>{if(!res.destroyed&&!res.writableEnded){res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value));}};
  if(req.headers.host!==new URL(origin).host){reply(403,{error:'HOST_DENIED'});return;}
  if(req.method==='GET'&&(req.url==='/'||req.url==='/fixture.js')){
   res.writeHead(200,{'Content-Type':req.url==='/'?'text/html; charset=utf-8':'text/javascript; charset=utf-8'});
   res.end(req.url==='/'?o.html:o.script);return;
  }
  if(req.method!=='POST'||req.url!=='/test/blomp-upload'){reply(404,{error:'NO_ROUTE'});return;}
  const cookie=req.headers.cookie??'',expected='blomp_test_session='+session;
  const a=Buffer.from(cookie),b=Buffer.from(expected);
  if(req.headers.origin!==origin||req.headers['sec-fetch-site']==='cross-site'||a.length!==b.length||!timingSafeEqual(a,b)||req.headers['x-blomp-test']!=='1'){
   reply(403,{error:'UNAUTHORIZED'});return;
  }
  const size=Number(req.headers['content-length']),hash=req.headers['x-content-sha256'];
  if(req.headers['content-type']!=='application/octet-stream'||!Number.isSafeInteger(size)||size<=0||size>Math.floor(64*1024*1024*.9)||typeof hash!=='string'||!/^[a-f0-9]{64}$/.test(hash)){
   reply(400,{error:'INVALID_UPLOAD'});return;
  }
  if(busy){reply(409,{error:'UPLOAD_BUSY'});return;}
  busy=true;const c=new AbortController();
  req.on('aborted',()=>c.abort());res.on('close',()=>{if(!res.writableEnded)c.abort();});
  const task=(async()=>{
   try{
    const receipt=await uploadRecoverableMock({ledger:o.ledger,adapter:o.adapter,owner,header:'Bearer '+gateway,secret:gateway,source:req,size,expectedSha256:hash,signal:c.signal,timeoutMs:1000});
    reply(200,receipt);
   }catch(e){
    const code=e instanceof Error?e.message:'UNKNOWN';
    reply(code==='MOCK_QUOTA_DENIED'?429:422,{error:code==='MOCK_QUOTA_DENIED'?'LOCAL_MOCK_QUOTA_EXCEEDED':'MOCK_UPLOAD_FAILED'});
   }finally{busy=false;}
  })();
  pending.add(task);void task.finally(()=>pending.delete(task));
 });
 server.requestTimeout=30000;server.headersTimeout=5000;
 await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',()=>resolve());});
 const addr=server.address();if(!addr||typeof addr==='string')throw Error('LOOPBACK_BIND_FAILED');
 origin='http://127.0.0.1:'+addr.port;
 let closing:Promise<void>|undefined;
 return {origin,owner,session,close(){return closing??=(async()=>{server.closeAllConnections();await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()));await Promise.allSettled([...pending]);})();}};
}
