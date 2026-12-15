import {readFileSync,writeFileSync,realpathSync,lstatSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {dirname,resolve,join,isAbsolute,win32} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const sha=b=>createHash('sha256').update(b).digest('hex');
const nonempty=s=>typeof s==='string'&&s.trim().length>0;
const integer=n=>Number.isSafeInteger(n);
export function pcm(b){
 assert(b.length>=44&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WAVE','RIFF/WAVE required');
 assert.equal(b.readUInt32LE(4)+8,b.length,'RIFF length');
 let fmt,data;
 for(let p=12;p<b.length;){
  assert(p+8<=b.length,'truncated chunk');const id=b.toString('ascii',p,p+4),n=b.readUInt32LE(p+4),start=p+8,end=start+n;assert(end+(n%2)<=b.length,'truncated chunk payload');
  if(id==='fmt '){assert(!fmt&&n>=16,'unique PCM fmt');assert.equal(b.readUInt16LE(start),1,'integer PCM only');fmt={channels:b.readUInt16LE(start+2),rate:b.readUInt32LE(start+4),byteRate:b.readUInt32LE(start+8),block:b.readUInt16LE(start+12),bits:b.readUInt16LE(start+14)}}
  if(id==='data'){assert(data===undefined,'duplicate data');data=n}
  p=end+n%2;
 }
 assert(fmt&&data>0,'fmt and nonempty data required');
 assert([1,2].includes(fmt.channels)&&[8,16,24,32].includes(fmt.bits)&&fmt.rate>0,'unsupported PCM parameters');
 assert.equal(fmt.block,fmt.channels*fmt.bits/8);assert.equal(fmt.byteRate,fmt.rate*fmt.block);assert.equal(data%fmt.block,0);
 return {sampleRate:fmt.rate,sampleCount:data/fmt.block,channels:fmt.channels,bits:fmt.bits};
}
const words=text=>Array.from(text.matchAll(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:[’'-][\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*/gu),m=>({id:'word:'+m.index+':'+(m.index+m[0].length),text:m[0]}));
const key=x=>x.wordId+':'+x.edge;
function unique(rows,label){assert(Array.isArray(rows),label);const m=new Map();for(const x of rows){assert(x&&typeof x==='object'&&nonempty(x.wordId)&&['start','end'].includes(x.edge),label+' invalid boundary');assert(!m.has(key(x)),label+' duplicate '+key(x));m.set(key(x),x)}return m}
function stats(a){if(!a.length)return {n:0,median:null,p95:null,max:null};const s=[...a].sort((a,b)=>a-b),i=Math.floor(s.length/2);return {n:s.length,median:s.length%2?s[i]:(s[i-1]+s[i])/2,p95:s[Math.ceil(s.length*.95)-1],max:s.at(-1)}}
export function evaluate(manifest,load){
 assert.equal(manifest.version,1);assert(['synthetic','human'].includes(manifest.mode));assert(Array.isArray(manifest.clips)&&manifest.clips.length);
 const totals={ru:{required:0,errors:[],missing:[],disagreements:[],clips:0,speakers:new Set()},en:{required:0,errors:[],missing:[],disagreements:[],clips:0,speakers:new Set()}},seen=new Set(),out=[];
 for(const c of manifest.clips){
  assert(nonempty(c.id)&&!seen.has(c.id),'duplicate clip');seen.add(c.id);assert(Object.hasOwn(totals,c.language),'RU/EN only');assert(nonempty(c.text)&&nonempty(c.wav)&&nonempty(c.speaker),'clip metadata');assert(/^[a-f0-9]{64}$/.test(c.sha256),'WAV SHA256 required');const b=load(c.wav);assert.equal(sha(b),c.sha256,'WAV SHA256 mismatch');const f=pcm(b);assert.equal(c.sampleRate,f.sampleRate);assert.equal(c.sampleCount,f.sampleCount);
  const valid=new Set(words(c.text).map(w=>w.id)),required=unique(c.required,'required'),reference=unique(c.reference,'reference'),operator=unique(c.operator,'operator');assert(required.size>0,'empty denominator');
  const identities=[c.reviewerA,c.reviewerB,c.operatorId];assert(identities.every(nonempty)&&new Set(identities).size===3,'distinct reviewer/operator IDs required');
  if(manifest.mode==='human'){assert(nonempty(c.sourceUrl)&&nonempty(c.license)&&nonempty(c.attribution),'provenance required');assert.equal(c.independentReviewDeclared,true);assert.equal(c.blindOperatorDeclared,true);}
  const check=(m,kind)=>{for(const [k,x] of m){assert(valid.has(x.wordId),'invalid UTF-16 word ID '+x.wordId);assert(required.has(k),'unexpected '+kind+' boundary '+k);if(kind!=='required'){assert(integer(x.sample)&&x.sample>=0&&x.sample<=f.sampleCount&&(x.edge!=='start'||x.sample<f.sampleCount),'sample out of range');}}};
  check(required,'required');check(reference,'reference');check(operator,'operator');
  assert.equal(reference.size,required.size,'reference incomplete');
  const t=totals[c.language];t.clips++;t.speakers.add(c.speaker);t.required+=required.size;const rows=[];
  for(const [k,x] of required){const ref=reference.get(k),op=operator.get(k);assert(integer(ref.reviewerASample)&&integer(ref.reviewerBSample),'two reference samples required');for(const n of [ref.reviewerASample,ref.reviewerBSample])assert(n>=0&&n<=f.sampleCount&&(x.edge!=='start'||n<f.sampleCount),'review sample out of range');
   const disagreement=Math.abs(ref.reviewerASample-ref.reviewerBSample)*1000/f.sampleRate;
   if(ref.reviewerASample!==ref.reviewerBSample){assert(nonempty(ref.resolution),'reference disagreement unresolved');t.disagreements.push({clip:c.id,key:k,ms:disagreement});}else assert.equal(ref.sample,ref.reviewerASample,'consensus mismatch');
   if(!op){t.missing.push({clip:c.id,key:k});rows.push({key:k,reference:ref.sample,operator:null,errorMs:null});continue}
   const errorMs=Math.abs(op.sample-ref.sample)*1000/f.sampleRate;t.errors.push(errorMs);rows.push({key:k,reference:ref.sample,operator:op.sample,errorMs});
  }
  out.push({id:c.id,language:c.language,sha256:c.sha256,pcm:f,rows});
 }
 const languages=Object.fromEntries(Object.entries(totals).map(([lang,t])=>{const s=stats(t.errors),coverage=t.required?s.n/t.required:0;return [lang,{required:t.required,coverage,missing:t.missing,disagreements:t.disagreements,clips:t.clips,speakers:t.speakers.size,...s,thresholdPass:coverage===1&&s.n>0&&s.median<=100&&s.p95<=250,pilotSizeMet:t.clips>=10&&t.speakers.size>=2&&t.required>=100}]}));
 return {mode:manifest.mode,languages,clips:out,technicalThresholdPass:Object.values(languages).every(x=>x.thresholdPass),humanAccuracyAccepted:false,limitations:'Human declarations are not proof of independence or listening. Synthetic data never establish human accuracy. Separate reviewer adjudication and full text review required.'};
}
// The manifest directory is the input boundary. Do not follow links in clip paths.
function localWav(root,p){
 assert(nonempty(p)&&!isAbsolute(p)&&!win32.isAbsolute(p)&&!p.includes(':'),'relative WAV path required');
 const parts=p.split(/[\\/]/);assert(parts.every(x=>x&&x!=='.'&&x!=='..'),'invalid WAV path segment');
 let current=root;
 for(const [i,part] of parts.entries()){
  current=join(current,part);const st=lstatSync(current);
  assert(!st.isSymbolicLink(),'WAV symbolic links forbidden');
  assert(i===parts.length-1?st.isFile():st.isDirectory(),'invalid WAV path type');
 }
 return readFileSync(current);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){try{assert.equal(process.argv.length,4,'Usage: node deployment/histoviva-anchor-accuracy.mjs manifest.json report.json');const input=resolve(process.argv[2]);const output=resolve(process.argv[3]);assert.notEqual(input,output,'distinct report path required');const m=JSON.parse(readFileSync(input,'utf8'));const root=realpathSync(dirname(input));const report=evaluate(m,p=>localWav(root,p));writeFileSync(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'});process.exitCode=report.technicalThresholdPass?0:1}catch(e){console.error(e.message);process.exitCode=2}}
