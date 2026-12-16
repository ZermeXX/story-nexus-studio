import {request} from 'node:https';
import {signS3Fixture,BLOMP_S3_ENDPOINT} from './blompS3Fixture.server';
import {assertBlompUploadPreflight} from './blompUploadPreflight.server';

// No enable flag. No provider quota verifier exists yet. Production cannot reach
// the private HTTPS primitive or read credentials through this module.
export function openBlompHttps(header:string|undefined,gatewaySecret:string|undefined):never{
 return assertBlompUploadPreflight(header,gatewaySecret,undefined);
}
export function blompHttpsOptions(path:string,timeoutMs:number){
 if(!/^\/[a-z0-9][a-z0-9-]{2,62}\/[A-Za-z0-9._~%/-]+$/.test(path)||path.split('/').some(p=>p==='.'||p==='..')||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>30000)throw Error('INVALID_HTTPS_REQUEST');
 const host=new URL(BLOMP_S3_ENDPOINT).hostname;
 return Object.freeze({protocol:'https:',hostname:host,port:443,servername:host,rejectUnauthorized:true,minVersion:'TLSv1.2' as const,agent:false as const,path,timeout:timeoutMs});
}
// Prepared, deliberately unreachable until trusted quota + durable remote
// reservation and credential provisioning are reviewed. No exported network hook.
async function preparedRequest(o:{method:'GET'|'POST'|'PUT'|'DELETE';path:string;query:Record<string,string>;body:Uint8Array;timeoutMs:number;signal:AbortSignal}):Promise<Buffer>{
 // Unconditional preflight precedes even environment access; no caller policy.
 // Keep the unconditional block, but avoid a never-returning call making
 // TypeScript control-flow narrowing in the prepared body unreachable.
 const deny:()=>void=()=>{openBlompHttps(undefined,undefined);};
 deny();
 const access=process.env.BLOMP_S3_ACCESS_KEY,secret=process.env.BLOMP_S3_SECRET_KEY;
 if(!access||!/^BLMP[A-Za-z0-9]+$/.test(access)||!secret)throw Error('SERVER_CREDENTIALS_UNAVAILABLE');
 const options=blompHttpsOptions(o.path,o.timeoutMs);
 const signed=signS3Fixture({method:o.method,path:o.path,query:o.query,host:options.hostname,body:o.body,access,secret,date:new Date()});
 return new Promise((resolve,reject)=>{
  const r=request({...options,method:o.method,path:o.path+(signed.query?'?'+signed.query:''),signal:o.signal,headers:{...signed.headers,'content-length':o.body.byteLength}},res=>{
   if(!res.statusCode||res.statusCode<200||res.statusCode>=300){res.destroy();reject(Error('S3_HTTP_'+res.statusCode));return;}
   let size=0;const chunks:Buffer[]=[];
   res.on('data',(b:Buffer)=>{size+=b.length;if(size>65536){r.destroy(Error('S3_RESPONSE_LIMIT'));return;}chunks.push(b);});
   res.on('error',()=>reject(Error('S3_RESPONSE_ERROR')));res.on('aborted',()=>reject(Error('S3_RESPONSE_ABORTED')));
   res.on('end',()=>resolve(Buffer.concat(chunks)));
  });
  const timer=setTimeout(()=>r.destroy(Error('S3_TIMEOUT')),o.timeoutMs);
  r.on('error',()=>reject(Error('S3_TRANSPORT_ERROR')));r.on('close',()=>clearTimeout(timer));r.end(o.body);
 });
}
// Keep the implementation typechecked but not callable by consumers.
void preparedRequest;
