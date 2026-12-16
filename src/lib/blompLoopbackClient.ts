import {sha256,verifyReceipt,type UploadReceipt,type UploadTransport} from './blompUploadMock';
// Only injected by the isolated test fixture; no discovery, fallback or live endpoint.
export function createLoopbackUploadMock():UploadTransport{
 return {async upload(file,signal,progress){
  const hash=await sha256(file);signal.throwIfAborted();
  return new Promise<UploadReceipt>((resolve,reject)=>{
   const xhr=new XMLHttpRequest();
   const cancel=()=>xhr.abort();
   const finish=(error?:Error,receipt?:UploadReceipt)=>{
    signal.removeEventListener('abort',cancel);
    if(error)reject(error);else resolve(receipt!);
   };
   xhr.open('POST','/test/blomp-upload');xhr.timeout=35000;
   xhr.setRequestHeader('Content-Type','application/octet-stream');
   xhr.setRequestHeader('X-Blomp-Test','1');xhr.setRequestHeader('X-Content-SHA256',hash);
   xhr.upload.onprogress=e=>progress(Math.min(e.loaded,file.size));
   xhr.onerror=()=>finish(Error('MOCK_NETWORK_ERROR'));
   xhr.ontimeout=()=>finish(Error('MOCK_HTTP_TIMEOUT'));
   xhr.onabort=()=>finish(Error('MOCK_CANCELLED'));
   xhr.onload=()=>{try{
    const value=JSON.parse(xhr.responseText);
    if(xhr.status!==200)throw Error(value.error??'MOCK_HTTP_ERROR');
    verifyReceipt(value,file.size,hash);finish(undefined,value);
   }catch(e){finish(e instanceof Error?e:Error('MOCK_INVALID_RECEIPT'));}};
   signal.addEventListener('abort',cancel,{once:true});
   if(signal.aborted){finish(Error('MOCK_CANCELLED'));return;}
   xhr.send(file);
  });
 }};
}
