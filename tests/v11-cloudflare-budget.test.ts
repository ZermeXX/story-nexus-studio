import {test,expect} from 'bun:test';
import {model,reserveNeurons,disabledCloudflareTransport} from '../src/lib/v11/cloudflare-budget.server';
test('conservative context reservation and retired models denied',()=>{expect(reserveNeurons(model,128)).toBe(204);for(const id of ['@cf/meta/llama-3.2-1b-instruct','@cf/qwen/qwen3-30b-a3b-fp8'])expect(()=>reserveNeurons(id,128)).toThrow();expect(()=>reserveNeurons(model,129)).toThrow();});
test('transport cannot dispatch',async()=>{await expect(disabledCloudflareTransport()).rejects.toThrow('CLOUDFLARE_DISABLED');});
