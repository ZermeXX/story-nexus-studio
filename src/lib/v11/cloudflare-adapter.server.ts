import {model} from './cloudflare-budget.server';
export const cloudflarePolicy=Object.freeze({enabled:false,dailyNeurons:10000,reset:'00:00 UTC',model,inputPerMillion:1542,outputPerMillion:10158,source:'https://developers.cloudflare.com/workers-ai/platform/pricing/',checked:'2026-12-07'});
export async function rehearseCloudflare(transport:(body:{prompt:string;max_tokens:number})=>Promise<unknown>,prompt:string){
 if(typeof prompt!=='string'||!prompt.trim()||prompt.length>2000)throw Error('INVALID_PROMPT');
 const r=await transport({prompt,max_tokens:128}) as {success?:boolean;result?:{response?:unknown}};
 if(r?.success!==true||typeof r.result?.response!=='string')throw Error('INVALID_PROVIDER_RESPONSE');
 return r.result.response;
}
