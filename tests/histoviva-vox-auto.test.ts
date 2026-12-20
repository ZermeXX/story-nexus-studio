import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {voiceParts} from '../src/lib/histoviva-vox.server';
import {suggestSceneWords} from '../src/utils/autoSceneWords';
import {sceneCuts} from '../src/utils/histovivaSceneHandoff';
import {rememberVoice,sessionVoice} from '../src/utils/voiceSession';
import type {LongSpeechDraft} from '../src/utils/histovivaLongSpeechDraft';

test('Vox sections preserve sentences and reject oversized input',()=>{
 const phrase='a'.repeat(719)+'.';
 assert.deepEqual(voiceParts(phrase+' Next.\r\n\nПривет!'),[phrase,'Next.','Привет!']);
 for(const input of [' ','a\0b',phrase+'a','a\n'.repeat(121),'b'.repeat(40001)])assert.throws(()=>voiceParts(input));
});
test('session WAV cannot cross projects, revisions or stores',()=>{
 const s={} as Parameters<typeof rememberVoice>[0],wav={} as File;
 const b={project_id:'A',revision:2} as NonNullable<Parameters<typeof sessionVoice>[1]>;
 rememberVoice(s,'A',2,wav);
 assert.equal(sessionVoice(s,b),wav);
 assert.equal(sessionVoice(s,{...b,revision:3}),null);
 assert.equal(sessionVoice(s,{...b,project_id:'B'}),null);
 assert.equal(sessionVoice({...s} as typeof s,b),null);
});
const draft={sample_count:120*1600,candidates:Array.from({length:12},(_,i)=>({
 word_id:'w'+i,start_sample:i*16000,end_sample:i*16000+8000
}))} as unknown as LongSpeechDraft;
const ids=['a','b','c','d'],saved={c:{wordId:'w6',sample:String(61*1600),locked:true}};
const rows=['1','','7',''].map(word=>({word,frame:word==='7'?'61':''}));
test('fill both sides of a manual cut without moving it or mutating input',()=>{
 const result=suggestSceneWords(draft,ids,saved,rows);
 assert.deepEqual(result.map(r=>r.word),['1','4','7','10']);
 assert.deepEqual(sceneCuts(draft,ids,saved,result).c,saved.c);
 assert.equal(rows[1].word,'');
});
test('refuse conflicting or insufficient anchors',()=>{
 for(const word of ['2','6'])assert.throws(()=>suggestSceneWords(draft,ids,saved,rows.map((r,i)=>i===2?{...r,word}:r)));
});
