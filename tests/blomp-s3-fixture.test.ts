import {test,expect} from 'bun:test';
import {createServer} from 'node:http';
import {createHash,createHmac} from 'node:crypto';
import {BlompS3Fixture,createLiveBlompS3,signS3Fixture} from '../src/lib/blompS3Fixture.server';
test('live path and nonloopback endpoints rejected',()=>{
 expect(()=>createLiveBlompS3()).toThrow('BLOMP_LIVE_DISABLED');
 expect(()=>new BlompS3Fixture('https://storage.blomp.com','bucket','key')).toThrow('FIXTURE_ONLY');
});
test('signature deterministic and payload changes signature',()=>{
 const o={method:'PUT',path:'/bucket/key',query:{uploadId:'a+b',partNumber:'1'},host:'127.0.0.1:1234',body:Buffer.from('abc'),access:'FIXTUREACCESS',secret:'fixture-only-not-a-provider-secret',date:new Date('2026-12-16T00:00:00Z')};
 const s=signS3Fixture(o);expect(s.query).toBe('partNumber=1&uploadId=a%2Bb');
 expect(s.headers['x-amz-content-sha256']).toBe(createHash('sha256').update('abc').digest('hex'));
 expect(s.headers.authorization).toBe(signS3Fixture(o).headers.authorization);
 expect(s.headers.authorization).not.toBe(signS3Fixture({...o,body:Buffer.from('abd')}).headers.authorization);
});
async function fixture(mode:string,fn:(a:BlompS3Fixture,seen:string[])=>Promise<void>){
 const seen:string[]=[];
 const s=createServer(async(req,res)=>{
  const body:Buffer[]=[];for await(const chunk of req)body.push(chunk);
  const b=Buffer.concat(body);seen.push(req.method+' '+req.url);
  if(req.headers['x-amz-content-sha256']!==createHash('sha256').update(b).digest('hex')||!req.headers.authorization?.startsWith('AWS4-HMAC-SHA256 ')){res.writeHead(403);res.end();return;}
  if(mode==='redirect'){res.writeHead(302,{Location:'http://127.0.0.1:1/'});res.end();return;}
  if(mode==='stall')return;
  if(mode==='xml-error'){res.end('<Error><Code>InternalError</Code></Error>');return;}
  if(req.method==='POST'&&req.url?.includes('uploads='))res.end('<InitiateMultipartUploadResult><UploadId>local-id</UploadId></InitiateMultipartUploadResult>');
  else if(req.method==='PUT'){res.setHeader('ETag','"'+createHash('md5').update(b).digest('hex')+'"');res.end();}
  else if(req.method==='POST')res.end('<CompleteMultipartUploadResult><ETag>"fixture-1"</ETag></CompleteMultipartUploadResult>');
  else{res.writeHead(204);res.end();}
 });
 await new Promise<void>(r=>s.listen(0,'127.0.0.1',r));const addr=s.address();if(!addr||typeof addr==='string')throw Error('BIND');
 try{await fn(new BlompS3Fixture('http://127.0.0.1:'+addr.port,'bucket','folder/key',mode==='stall'?30:1000),seen);}
 finally{s.closeAllConnections();await new Promise<void>(r=>s.close(()=>r()));}
}
test('local create part complete abort and local SHA256',()=>fixture('ok',async(a,seen)=>{
 const id=await a.create();expect(id).toBe('local-id');
 const p=await a.part(id,1,Buffer.from('abc'));expect(p.sha256).toBe(createHash('sha256').update('abc').digest('hex'));
 expect(await a.complete(id,[p])).toEqual({etag:'"fixture-1"',remoteSha256Verified:false});
 await a.abort(id);expect(seen.map(x=>x.split(' ')[0])).toEqual(['POST','PUT','POST','DELETE']);
}));
test('redirect is rejected without following',()=>fixture('redirect',async(a,seen)=>{await expect(a.create()).rejects.toThrow('S3_HTTP_302');expect(seen.length).toBe(1);}));
test('embedded XML error rejected',()=>fixture('xml-error',async(a)=>{await expect(a.create()).rejects.toThrow('S3_XML_ERROR');}));
test('stalled HTTP bounded',()=>fixture('stall',async(a)=>{await expect(a.create()).rejects.toThrow('S3_TIMEOUT');}));
