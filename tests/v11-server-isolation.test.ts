import {test,expect} from 'bun:test';
import {readFileSync} from 'node:fs';
test('legacy network handlers are not mounted in V1.1',()=>{
 const source=readFileSync('server.ts','utf8');
 for(const marker of ['GoogleGenAI','registerEdgeTtsApi','/api/gemini/','/api/cloudflare/','/api/proxy-image','await fetch('])expect(source).not.toContain(marker);
 expect(source).toContain('registerV11ConnectionApi(app,quota)');
 expect(source).toContain("path.join(privateDir, 'nexus-quota.sqlite')");
});
