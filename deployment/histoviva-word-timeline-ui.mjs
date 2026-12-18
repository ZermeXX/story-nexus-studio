import {chromium} from 'playwright';
import {build} from 'esbuild';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const origin='http://127.0.0.1:3000';
const sha=b=>createHash('sha256').update(b).digest('hex');
const fixture=JSON.parse(readFileSync('fixture/project.json','utf8'));
const source='First second first fourth fifth';
const bundle=await build({stdin:{contents:"export {ProjectStorage,openProjectDatabase} from './src/utils/projectStorage';export {AssetStore} from './src/components/art/assetStore';export {createAssetMetadata} from './src/components/art/assetMetadata';export {draftWords} from './src/utils/histovivaAnchorDraft';",resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,format:'iife',globalName:'WordFixture',platform:'browser'});
writeFileSync('dist/__word-fixture.js',bundle.outputFiles[0].text);
const out=[],expected=[0,52800,96000],starts=[0,24000,48000,96000,120000];
let reference;
for(const width of [1600,390]){
 const context=await chromium.launchPersistentContext('word-browser-profile',{headless:true,viewport:{width,height:900},acceptDownloads:true,serviceWorkers:'block'});
 const page=context.pages()[0],external=[],errors=[];
 page.on('request',r=>{if(!r.url().startsWith(origin+'/')&&!/^(blob:|data:)/.test(r.url()))external.push(r.url())});
 page.on('pageerror',e=>errors.push(String(e)));
 try{
  await page.goto(origin+'/');await page.locator('#crown-splash').waitFor({state:'detached'});
  if(width===1600){
   await page.addScriptTag({url:origin+'/__word-fixture.js'});
   const draft=await page.evaluate(async({f,wav,pngs,source,starts})=>{
    const A=window.WordFixture,s=new A.ProjectStorage(await A.openProjectDatabase());
    try{
     const {histoviva_master:_,...payload}=f.content.payload;payload.script=source;
     await s.createProject(f.content.project,payload);
     await s.bindHistovivaMaster(f.content.project.projectId,f.content.project.revision,source,[{source_start:0,source_end:source.length,spoken_start:0,spoken_end:source.length,kind:'copy'}],new Blob([Uint8Array.from(wav)],{type:'audio/wav'}));
     const p=await s.getProject('histoviva',f.content.project.projectId),snap=await s.getSnapshot('histoviva',p.projectId),b=snap.payload.histoviva_master,art=await A.AssetStore.open();
     try{for(let i=0;i<3;i++){const file=new File([Uint8Array.from(pngs[i])],'still-'+i+'.png',{type:'image/png'});await art.add(p,{id:'asset'+(i+1),file,category:'image',metadata:await A.createAssetMetadata(file)})}}finally{art.close()}
     await s.setActiveProject('histoviva',p.projectId);
     return {version:'long-scene-draft-1',project_id:p.projectId,script_sha256:b.script_sha256,spoken_sha256:b.spoken_sha256,wav_sha256:b.master_audio.sha256,sample_rate:48000,sample_count:144000,sections:[{start_sample:0,end_sample:144000,start_word:0,end_word:5}],candidates:A.draftWords(source).map((w,i)=>i===1?null:{word_id:w.id,text:w.text,start_sample:starts[i],end_sample:starts[i]+16000}),audio_text_verified:false,alignment_status:'unresolved',production_ready:false};
    }finally{s.close()}
   },{f:fixture,wav:Array.from(readFileSync('fixture/master.wav')),pngs:[0,1,2].map(i=>Array.from(readFileSync('fixture/still-'+i+'.png'))),source,starts});
   writeFileSync('fixture/word-draft.json',JSON.stringify(draft));
   await page.reload();await page.locator('#crown-splash').waitFor({state:'detached'});
  }
  const panel=page.locator('[data-histoviva-montage-diagnostic]');await panel.locator(':scope > summary').click();
  const long=panel.locator('[data-histoviva-long-speech]');await long.locator(':scope > summary').click();
  await long.getByLabel('Long speech WAV').setInputFiles('fixture/master.wav');
  await long.getByLabel('Import speech draft').waitFor();
  if(width===1600)await long.getByLabel('Import speech draft').setInputFiles('fixture/word-draft.json');
  else await long.getByText('Черновик восстановлен.',{exact:true}).waitFor();
  const hand=long.locator('[data-scene-handoff]');await hand.getByRole('button',{name:'Открыть метки монтажа'}).click();
  await hand.getByLabel('Scene word 1',{exact:true}).waitFor();
  if(width===1600){
   for(const [i,n] of [1,3,4].entries()){
    await hand.getByRole('button',{name:'Выбрать из текста'}).nth(i).click();
    const picker=hand.getByLabel('Слова озвучки для кадра '+(i+1));
    assert(await picker.locator('option[value="2"]').isDisabled());
    await picker.selectOption(String(n));
   }
   await hand.getByLabel('Scene frame 2',{exact:true}).fill('33');
  } else {
   assert.equal(await hand.getByLabel('Scene word 2',{exact:true}).inputValue(),'3');
   assert(await hand.getByLabel('Scene word 2',{exact:true}).isDisabled());
   assert.equal(await hand.getByLabel('Scene frame 2',{exact:true}).inputValue(),'33');
  }
  await hand.getByRole('button',{name:'Применить границы к монтажу'}).click();
  await hand.getByText('Границы сохранены в этом браузере. Защищено меток: 1.',{exact:true}).waitFor();
  const dl=page.waitForEvent('download');await hand.getByRole('button',{name:'Скачать пословный план сцен JSON'}).click();
  const planPath='evidence/words-'+width+'.json';await (await dl).saveAs(planPath);
  const raw=readFileSync(planPath),plan=JSON.parse(raw);
  assert.equal(plan.mode,'scene-word-plan-v1');assert.deepEqual(plan.boundaries.map(x=>x.sample),expected);
  assert.deepEqual(plan.missing,[2]);assert.deepEqual(plan.shots.map(s=>s.words.map(w=>w.ordinal)),[[1,3],[],[4,5]]);
  assert.equal(plan.production_ready,false);assert.equal(plan.audio_text_verified,false);assert.equal(plan.alignment_status,'unresolved');
  if(reference)assert(raw.equals(reference));else reference=raw;
  for(const summary of await hand.locator('summary').all())await summary.click();
  await hand.screenshot({path:'evidence/word-timeline-'+width+'.png'});
  await panel.getByLabel('Diagnostic WAV').setInputFiles('fixture/master.wav');
  await panel.getByText('Метки восстановлены.',{exact:true}).waitFor();
  for(let i=0;i<3;i++)assert.equal(Number(await panel.getByLabel('Diagnostic sample '+i,{exact:true}).inputValue()),expected[i]);
  assert(await panel.getByLabel('Защитить метку 2').isChecked());
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  await panel.getByRole('button',{name:'Создать диагностический MP4'}).click();
  await panel.getByText('Физический диагностический MP4 проверен.',{exact:true}).waitFor({timeout:240000});
  const download=page.waitForEvent('download');await panel.getByRole('link',{name:'Скачать MP4'}).click();const file='evidence/word-montage-'+width+'.mp4';await (await download).saveAs(file);
  const hash=sha(readFileSync(file));assert((await panel.textContent()).includes(hash));
  const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-count_frames','-show_streams','-of','json',file]));
  const v=probe.streams.find(s=>s.codec_type==='video'),a=probe.streams.find(s=>s.codec_type==='audio');
  assert.equal(v.codec_name,'h264');assert.equal(v.width,1280);assert.equal(v.height,720);assert.equal(v.avg_frame_rate,'30/1');assert.equal(Number(v.nb_read_frames),90);assert.equal(Number(v.start_time),0);assert.equal(Number(v.duration),3);
  assert.equal(a.codec_name,'aac');assert.equal(a.sample_rate,'48000');assert.equal(a.channels,2);assert.equal(Number(a.start_time),0);assert.equal(Number(a.duration_ts),144000);
  execFileSync('ffmpeg',['-v','error','-xerror','-i',file,'-f','null','-']);
  const rgb=execFileSync('ffmpeg',['-v','error','-i',file,'-vf','scale=1:1','-f','rawvideo','-pix_fmt','rgb24','-']);assert.equal(rgb.length,270);
  for(let i=0;i<90;i++){const j=i<33?0:i<60?1:2,p=rgb.subarray(i*3,i*3+3);assert(p[j]>100&&[0,1,2].every(k=>k===j||p[j]>p[k]+50),'frame '+i)}
  const pcm=p=>execFileSync('ffmpeg',['-v','error','-i',p,'-map','0:a:0','-ac','1','-f','s16le','-']);
  const x=pcm('fixture/master.wav'),y=pcm(file);assert.equal(x.length,288000);assert(y.length>=x.length);
  for(let i=0;i<x.length;i+=9600){let xy=0,xx=0,yy=0;for(let j=i;j<i+9600;j+=2){const a=x.readInt16LE(j),b=y.readInt16LE(j);xy+=a*b;xx+=a*a;yy+=b*b}assert(xy>=.97*Math.sqrt(xx*yy)&&yy>0,'audio window '+i)}
  assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
  writeFileSync('evidence/ffprobe-'+width+'.json',JSON.stringify(probe,null,2));
  out.push({width,sha256:hash,word_plan_sha256:sha(raw),frames:90,cuts:[0,33,60],audio_samples:144000,external,errors});
  console.log('WORD_TIMELINE_PHYSICAL_PASS',JSON.stringify(out.at(-1)));
 }finally{await context.close();writeFileSync('evidence/word-timeline-report.json',JSON.stringify(out,null,2))}
}
