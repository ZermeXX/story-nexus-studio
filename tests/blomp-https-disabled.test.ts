import {test,expect} from 'bun:test';
import {signS3Fixture} from '../src/lib/blompS3Fixture.server';
import {openBlompHttps,blompHttpsOptions} from '../src/lib/blompHttpsDisabled.server';
// AWS S3 SigV4 header-based authentication examples:
// https://docs.aws.amazon.com/AmazonS3/latest/API/sig-v4-header-based-auth.html
const base={method:'GET',path:'/',host:'examplebucket.s3.amazonaws.com',body:new Uint8Array(0),access:'AKIAIOSFODNN7EXAMPLE',secret:'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',date:new Date('2013-05-24T00:00:00Z')};
test('AWS published lifecycle known answer',()=>{
 const s=signS3Fixture({...base,query:{lifecycle:''}});
 expect(s.query).toBe('lifecycle=');
 expect(s.headers.authorization.split('Signature=')[1]).toBe('fea454ca298b7da1c68078a5d1bdbfbbe0d65c699e0f91ac7a200a0136783543');
});
test('AWS published list objects known answer',()=>{
 const s=signS3Fixture({...base,query:{'max-keys':'2',prefix:'J'}});
 expect(s.query).toBe('max-keys=2&prefix=J');
 expect(s.headers.authorization.split('Signature=')[1]).toBe('34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7');
});
test('HTTPS policy fixed TLS endpoint and bounded timeout',()=>{
 expect(blompHttpsOptions('/bucket/key',1000)).toEqual({protocol:'https:',hostname:'storage.blomp.com',port:443,servername:'storage.blomp.com',rejectUnauthorized:true,minVersion:'TLSv1.2',agent:false,path:'/bucket/key',timeout:1000});
 for(const p of ['https://evil.invalid/key','//evil.invalid/key','/bucket/../key','/bucket/key?x=1'])expect(()=>blompHttpsOptions(p,1000)).toThrow('INVALID_HTTPS_REQUEST');
 expect(()=>blompHttpsOptions('/bucket/key',30001)).toThrow('INVALID_HTTPS_REQUEST');
});
test('live HTTPS fails closed even with valid gateway authorization',()=>{
 const secret='a'.repeat(64);
 expect(()=>openBlompHttps(undefined,secret)).toThrow('UNAUTHORIZED');
 expect(()=>openBlompHttps('Bearer '+secret,secret)).toThrow('UNVERIFIED_FREE_QUOTA');
});
