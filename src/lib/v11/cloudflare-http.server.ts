import {model,reserveNeurons} from './cloudflare-budget.server';
type FakeHttp=(url:string,init:RequestInit)=>Promise<Response>;
// Production entry point is unconditionally disabled. No global fetch reference.
export async function cloudflareHttp():Promise<never>{throw Error('CLOUDFLARE_DISABLED');}
// Contract test only: dummy account and token, injected transport required.
export async function rehearseHttp(http:FakeHttp,prompt:string){
 if(typeof prompt!=='string'||!prompt.trim()||prompt.length>2000)throw Error('INVALID_PROMPT');
 reserveNeurons(model,128);
 const signal=AbortSignal.timeout(5000);
 const response=await http('https://api.cloudflare.com/client/v4/accounts/00000000000000000000000000000000/ai/run/'+model,{method:'POST',redirect:'error',signal,headers:{'Content-Type':'application/json','Authorization':'Bearer TEST_ONLY'},body:JSON.stringify({prompt,max_tokens:128})});
 if(!response.ok||response.redirected)throw Error('PROVIDER_HTTP_ERROR');
 const result=await response.json() as {success?:boolean;result?:{response?:unknown}};
 if(result.success!==true||typeof result.result?.response!=='string')throw Error('INVALID_PROVIDER_RESPONSE');
 return result.result.response;
}
