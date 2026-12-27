import {test,expect} from 'bun:test';
import {analyzeReferenceText,lookupReferenceMetadata,parseReferenceUrl,referenceMarkdown,validateReferenceReport} from '../src/utils/referenceAnalysis';
import {applyModulePatch} from '../src/utils/scopedModulePersistence';
import {emptyProjectPayload} from '../src/utils/workspaceProjectContext';

const url='https://youtu.be/abcdefghijk?si=private-token';
const srt='1\n00:00:00,000 --> 00:00:10,000\nWhy now? Original fixture.\n\n2\n00:00:10,000 --> 00:00:20,000\nSecond cue.\n';
test('canonical link allowlist; never store tracking parameters or insecure URL',()=>{
 const source=parseReferenceUrl(url);
 expect(source.url).toBe('https://www.youtube.com/watch?v=abcdefghijk');
 for(const bad of ['https://www.youtube.com.evil.test/watch?v=abcdefghijk','http://youtu.be/abcdefghijk','https://user@youtu.be/abcdefghijk','https://youtu.be/short','https://youtube.com:444/watch?v=abcdefghijk']){
  expect(()=>parseReferenceUrl(bad)).toThrow();
 }
});
test('metadata request only; unavailable response does not fabricate data',async()=>{
 const source=parseReferenceUrl(url);
 const mock=async(input:RequestInfo|URL,init?:RequestInit)=>{
  expect(String(input)).toContain('https://www.youtube.com/oembed?');
  expect(init?.credentials).toBe('omit');
  expect(init?.redirect).toBe('error');
  expect(String(input)).not.toContain('private-token');
  return new Response(JSON.stringify({title:'Fixture title',author_name:'Fixture author',html:'not stored'}));
 };
 const data=await lookupReferenceMetadata(source,new AbortController().signal,mock as typeof fetch);
 expect(data).toEqual({...source,metadata:'available',title:'Fixture title',author:'Fixture author'});
 const unavailable=await lookupReferenceMetadata(source,new AbortController().signal,(async()=>{throw new Error('blocked');}) as typeof fetch);
 expect(unavailable).toEqual({...source,metadata:'unavailable'});
});
test('SRT measured speech statistics, TXT has no invented timing, malformed input rejected',()=>{
 const t=analyzeReferenceText(srt,'srt');
 expect(t).toMatchObject({words:6,questions:1,cueCount:2,spanSeconds:20,wordsPerMinute:18,first30Words:6});
 expect(analyzeReferenceText('Text without times.','txt')).toMatchObject({words:3,wordsPerMinute:null,cueCount:null});
 expect(analyzeReferenceText(srt.replace('00:00:10,000 --> 00:00:20,000','00:00:09,000 --> 00:00:20,000'),'srt').wordsPerMinute).toBeNull();
 expect(()=>analyzeReferenceText('1\n00:00:20,000 --> 00:00:10,000\nwrong','srt')).toThrow();
 expect(()=>analyzeReferenceText(' ','txt')).toThrow();
});
test('report allowlist, isolated module patch preserves production and source text',()=>{
 const report=validateReferenceReport({version:1,source:parseReferenceUrl(url),transcript:analyzeReferenceText(srt,'srt'),raw:srt});
 expect(JSON.stringify(report)).not.toContain('Original fixture');
 expect(referenceMarkdown(report)).toContain('HCQS-1.0');
 const payload={...emptyProjectPayload(),script:'unchanged',seoScript:'unchanged seo',production:{fps:30 as const,codec:'libx264' as const,resolution:'4k' as const,loopHours:0,scenes:[{id:'1',durationSec:7.54,text:'locked'}]}};
 const updated=applyModulePatch(payload,{module:'reference',reference:report});
 expect(updated.production).toEqual(payload.production);
 expect(updated.script).toBe(payload.script);
 expect(updated.seoScript).toBe(payload.seoScript);
 expect(updated.legacyExtras?.reference).toEqual(report);
 expect(applyModulePatch(updated,{module:'seo',seoScript:'new'}).legacyExtras?.reference).toEqual(report);
 expect(applyModulePatch(updated,{module:'reference',reference:undefined}).legacyExtras?.reference).toBeUndefined();
 expect(()=>validateReferenceReport({...report,transcript:{...report.transcript,wordsPerMinute:999}})).toThrow();
});
