// Defense in depth: legacy callers cannot use browser fetch or XHR to bypass the gateway.
export function allowedBrowserRequest(input:RequestInfo|URL,origin:string):boolean{
 try{const u=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url,origin);
 return u.origin===origin && (u.protocol==='http:'||u.protocol==='https:') && !u.username && !u.password;
 }catch{return false;}
}
export function installBrowserEgress(){
 const origin=window.location.origin;
 const nativeFetch=window.fetch.bind(window);
 window.fetch=(input,init)=>allowedBrowserRequest(input,origin)?nativeFetch(input,{...init,redirect:'error'}):Promise.reject(new Error('EXTERNAL_NETWORK_DISABLED'));
 const open=XMLHttpRequest.prototype.open;
 XMLHttpRequest.prototype.open=function(this:XMLHttpRequest,method:string,url:string|URL,...args:unknown[]){
 if(!allowedBrowserRequest(url,origin))throw Error('EXTERNAL_NETWORK_DISABLED');
 return Reflect.apply(open,this,[method,url,...args]);
 } as typeof open;
}
