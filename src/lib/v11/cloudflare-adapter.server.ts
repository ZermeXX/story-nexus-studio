export const cloudflarePolicy=Object.freeze({enabled:false,dailyNeurons:10000,reset:'00:00 UTC',model:'@cf/meta/llama-3.2-1b-instruct',inputPerMillion:2457,outputPerMillion:18252,source:'https://developers.cloudflare.com/workers-ai/platform/pricing/',checked:'2026-12-07'});
// Contract rehearsal only: injected fake transport, never wired to HTTP gateway.
export async function rehearseCloudflare(transport:(body:{prompt:string;max_tokens:number})=>Promise<unknown>,prompt:string){
 if(typeof prompt!=='string'||!prompt.trim()||prompt.length>2000)throw Error('INVALID_PROMPT');
 const result=await transport({prompt,max_tokens:128});
 const r=result as {success?:boolean;result?:{response?:unknown}};
 if(r?.success!==true||typeof r.result?.response!=='string')throw Error('INVALID_PROVIDER_RESPONSE');
 return r.result.response;
}
