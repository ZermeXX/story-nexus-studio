import {createHash,createHmac} from 'node:crypto';
import {request} from 'node:http';
// Candidate endpoint from prior design. No live network implementation or enable switch.
export const BLOMP_S3_ENDPOINT='https://storage.blomp.com';
export const BLOMP_S3_REGION='us-east-1';
const digest=(b:Uint8Array|string)=>createHash('sha256').update(b).digest('hex');
const hmac=(key:Uint8Array|string,value:string)=>createHmac('sha256',key).update(value).digest();
const enc=(s:string)=>encodeURIComponent(s).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
export function signS3Fixture(o:{method:string;path:string;query:Record<string,string>;host:string;body:Uint8Array;access:string;secret:string;date:Date}){
 const query=Object.entries(o.query).map(([k,v])=>[enc(k),enc(v)]).sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0).map(([k,v])=>k+'='+v).join('&');
 const stamp=o.date.toISOString().replace(/[:-]|\.\d{3}/g,''),day=stamp.slice(0,8),scope=day+'/'+BLOMP_S3_REGION+'/s3/aws4_request';
 const hash=digest(o.body),names='host;x-amz-content-sha256;x-amz-date';
 const canonical=[o.method,o.path,query,'host:'+o.host+'\nx-amz-content-sha256:'+hash+'\nx-amz-date:'+stamp+'\n',names,hash].join('\n');
 const key=hmac(hmac(hmac(hmac('AWS4'+o.secret,day),BLOMP_S3_REGION),'s3'),'aws4_request');
 const signature=hmac(key,['AWS4-HMAC-SHA256',stamp,scope,digest(canonical)].join('\n')).toString('hex');
 return {query,headers:{host:o.host,'x-amz-content-sha256':hash,'x-amz-date':stamp,authorization:'AWS4-HMAC-SHA256 Credential='+o.access+'/'+scope+', SignedHeaders='+names+', Signature='+signature}};
}
export function createLiveBlompS3():never{throw Error('BLOMP_LIVE_DISABLED');}
const empty=new Uint8Array(0);
const escapeXml=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
function field(xml:string,name:string){
 if(/<!|<Error(?:\s|>)/i.test(xml))throw Error('S3_XML_ERROR');
 const matches=[...xml.matchAll(new RegExp('<'+name+'>([^<>]+)</'+name+'>','g'))];
 if(matches.length!==1)throw Error('S3_INVALID_RESPONSE');return matches[0][1];
}
// Fixture-only transport: literal loopback, no DNS, no redirects, no real secrets.
export class BlompS3Fixture{
 #origin:URL;#path:string;#ms:number;
 #access='FIXTUREACCESS';#secret='fixture-only-not-a-provider-secret';
 constructor(origin:string,bucket:string,key:string,ms=1000){
  const u=new URL(origin);
  if(u.protocol!=='http:'||u.hostname!=='127.0.0.1'||!u.port||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error('FIXTURE_ONLY');
  if(!/^[a-z0-9][a-z0-9-]{2,62}$/.test(bucket)||!key||key.split('/').some(s=>!s||s==='.'||s==='..')||!Number.isSafeInteger(ms)||ms<1||ms>30000)throw Error('INVALID_FIXTURE');
  this.#origin=u;this.#path='/'+enc(bucket)+'/'+key.split('/').map(enc).join('/');this.#ms=ms;
 }
 async #send(method:string,query:Record<string,string>,body:Uint8Array=empty){
  const s=signS3Fixture({method,path:this.#path,query,host:this.#origin.host,body,access:this.#access,secret:this.#secret,date:new Date()});
  return new Promise<{xml:string;etag:string|undefined}>((resolve,reject)=>{
   const r=request({hostname:'127.0.0.1',port:this.#origin.port,method,path:this.#path+(s.query?'?'+s.query:''),headers:{...s.headers,'content-length':body.byteLength}},res=>{
    if(!res.statusCode||res.statusCode<200||res.statusCode>=300){res.destroy();reject(Error('S3_HTTP_'+res.statusCode));return;}
    let size=0;const chunks:Buffer[]=[];
    res.on('data',(chunk:Buffer)=>{size+=chunk.length;if(size>65536){r.destroy(Error('S3_RESPONSE_LIMIT'));return;}chunks.push(chunk);});
    res.on('error',reject);res.on('aborted',()=>reject(Error('S3_RESPONSE_ABORTED')));
    res.on('end',()=>resolve({xml:Buffer.concat(chunks).toString('utf8'),etag:typeof res.headers.etag==='string'?res.headers.etag:undefined}));
   });
   const timer=setTimeout(()=>r.destroy(Error('S3_TIMEOUT')),this.#ms);
   r.on('error',reject);r.on('close',()=>clearTimeout(timer));r.end(body);
  });
 }
 async create(){const r=await this.#send('POST',{uploads:''});const id=field(r.xml,'UploadId');if(!/^[A-Za-z0-9._~+\/=-]{1,1024}$/.test(id))throw Error('S3_INVALID_ID');return id;}
 async part(id:string,n:number,body:Uint8Array){
  if(!Number.isInteger(n)||n<1||n>10000||body.byteLength<1||body.byteLength>5*1024*1024)throw Error('S3_INVALID_PART');
  const r=await this.#send('PUT',{partNumber:String(n),uploadId:id},body);
  if(!r.etag||!/^"[a-f0-9]{32}"$/i.test(r.etag))throw Error('S3_INVALID_ETAG');
  return {number:n,etag:r.etag,sha256:digest(body)};
 }
 async complete(id:string,parts:readonly {number:number;etag:string}[]){
  if(!parts.length||parts.length>10000||parts.some((p,i)=>p.number!==i+1||!/^"[a-f0-9]{32}"$/i.test(p.etag)))throw Error('S3_INVALID_PARTS');
  const xml='<CompleteMultipartUpload>'+parts.map(p=>'<Part><PartNumber>'+p.number+'</PartNumber><ETag>'+escapeXml(p.etag)+'</ETag></Part>').join('')+'</CompleteMultipartUpload>';
  const r=await this.#send('POST',{uploadId:id},Buffer.from(xml));
  return {etag:field(r.xml,'ETag'),remoteSha256Verified:false as const};
 }
 async abort(id:string){await this.#send('DELETE',{uploadId:id});}
}
