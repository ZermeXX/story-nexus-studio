import {test,expect} from 'bun:test';
import {cloudflareHttp,rehearseHttp} from '../src/lib/v11/cloudflare-http.server';
test('disabled production transport',async()=>{await expect(cloudflareHttp()).rejects.toThrow('CLOUDFLARE_DISABLED');});
test('fixed URL and request restrictions with fake HTTP',async()=>{expect(await rehearseHttp(async(url,init)=>{expect(new URL(url).origin).toBe('https://api.cloudflare.com');expect(init.redirect).toBe('error');expect(init.signal).toBeDefined();expect(init.method).toBe('POST');return Response.json({success:true,result:{response:'mock'}});},'test')).toBe('mock');});
test('reject redirect and provider failure',async()=>{for(const status of [302,429,500])await expect(rehearseHttp(async()=>new Response(null,{status}),'test')).rejects.toThrow('PROVIDER_HTTP_ERROR');});
