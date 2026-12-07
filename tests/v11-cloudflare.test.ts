import {test,expect} from 'bun:test';
import {cloudflarePolicy,rehearseCloudflare} from '../src/lib/v11/cloudflare-adapter.server';
test('disabled policy and fake transport',async()=>{expect(cloudflarePolicy.enabled).toBe(false);expect(await rehearseCloudflare(async b=>{expect(b.max_tokens).toBe(128);return {success:true,result:{response:'mock'}}},'hello')).toBe('mock');await expect(rehearseCloudflare(async()=>({success:false}),'hello')).rejects.toThrow();});
