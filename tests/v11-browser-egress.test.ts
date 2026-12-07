import {test,expect} from 'bun:test';
import {allowedBrowserRequest} from '../src/lib/v11/browser-egress';
test('external requests fail closed',()=>{
 const origin='https://localhost:3000';
 for(const url of ['https://api.github.com','//api.telegram.org','https://localhost:3000.evil.test','data:text/plain,x','https://user@localhost:3000'])expect(allowedBrowserRequest(url,origin)).toBe(false);
 expect(allowedBrowserRequest('/api/v1.1/connections',origin)).toBe(true);
});
