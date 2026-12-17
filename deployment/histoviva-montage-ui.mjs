import {chromium} from 'playwright';
import {build} from 'esbuild';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const origin='http://127.0.0.1:3000',fixture=JSON.parse(readFileSync('fixture/project.json','utf8'));
const bundle=await build({stdin:{contents:"export {ProjectStorage,openProjectDatabase} from './src/utils/projectStorage';export {AssetStore} from './src/components/art/assetStore';export {createAssetMetadata} from './src/components/art/assetMetadata';",resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,format:'iife',globalName:'MontageFixture',platform:'browser'});
const mode=process.env.MONTAGE_PROFILE??(process.env.MONTAGE_FULLHD==='1'?'manual-fullhd-preview':'synthetic-diagnostic');
const [vw,vh,seconds]=({'synthetic-diagnostic':[1280,720,3],'manual-fullhd-preview':[1920,1080,15],'manual-qhd-preview':[2560,1440,6],'manual-4k-preview':[3840,2160,6]})[mode];const full=mode!=='synthetic-diagnostic',frames=seconds*30,segment=frames/3;
const browser=await chromium.launch({headless:true});const results=[];
try{
 for(const width of [1600,390]){
  const context=await browser.newContext({viewport:{width,height:900},acceptDownloads:true,serviceWorkers:'block'});const external=[],errors=[];
  try{
   await context.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===origin||['blob:','data:'].includes(u.protocol))return r.continue();external.push(u.href);return r.abort()});
   await context.route(origin+'/__montage_test_fixture.js',r=>r.fulfill({contentType:'application/javascript',body:bundle.outputFiles[0].text}));
   const page=await context.newPage();page.on('pageerror',e=>errors.push(String(e)));
   await page.goto(origin+'/story-nexus-studio/');await page.locator('#crown-splash').waitFor({state:'detached'});
   await page.addScriptTag({url:origin+'/__montage_test_fixture.js'});
   await page.evaluate(async ({f,wav,pngs})=>{const A=window.MontageFixture,s=new A.ProjectStorage(await A.openProjectDatabase());try{const {histoviva_master:master,...payload}=f.content.payload;await s.createProject(f.content.project,payload);await s.bindHistovivaMaster(f.content.project.projectId,f.content.project.revision,master.spoken_text,master.normalization_map,new Blob([Uint8Array.from(wav)],{type:'audio/wav'}));const current=await s.getProject('histoviva',f.content.project.projectId);const art=await A.AssetStore.open();try{for(let i=0;i<3;i++){const file=new File([Uint8Array.from(pngs[i])],'still-'+i+'.png',{type:'image/png'});await art.add(current,{id:'asset'+(i+1),file,category:'image',metadata:await A.createAssetMetadata(file)});}}finally{art.close()}await s.setActiveProject('histoviva',f.content.project.projectId)}finally{s.close()}},{f:fixture,wav:Array.from(readFileSync('fixture/master.wav')),pngs:[0,1,2].map(i=>Array.from(readFileSync('fixture/still-'+i+'.png')))});
   await page.reload();await page.locator('#crown-splash').waitFor({state:'detached'});
   const panel=page.locator('[data-histoviva-montage-diagnostic]');await panel.locator(':scope > summary').click();
   await panel.getByLabel('Montage preview profile').selectOption(mode);
   await panel.getByLabel('Diagnostic WAV').setInputFiles('fixture/master.wav');
   await panel.getByText('Связанные PNG из Nexus Art проверены.').waitFor();if(await panel.locator('[data-art-bound=true]').count()!==3||await panel.locator('input[accept=".png"]').count())throw Error('Art binding UI mismatch');
   for(let i=0;i<3;i++){await panel.getByLabel('Diagnostic word '+i).selectOption(['word:0:5','word:6:12','word:13:18'][i]);await panel.getByLabel('Diagnostic sample '+i).fill(String(i*48000*seconds/3));}
   const monitor=panel.locator('audio');
   const master=fixture.content.payload.histoviva_master,interval=seconds*16000;
   await panel.getByLabel('Diagnostic sample 1').fill('1600');
   await panel.getByText('Метки сохранены в этом браузере.',{exact:true}).waitFor();
   await page.reload();await page.locator('#crown-splash').waitFor({state:'detached'});
   await panel.locator(':scope > summary').click();
   await panel.getByLabel('Montage preview profile').selectOption(mode);
   await panel.getByLabel('Diagnostic WAV').setInputFiles('fixture/master.wav');
   await panel.getByText('Метки восстановлены.',{exact:true}).waitFor();
   if(await panel.getByLabel('Diagnostic sample 1').inputValue()!=='1600')throw Error('Lost saved mark');
   await panel.getByText('По таймкодам слов',{exact:true}).click();
   const timing={version:1,wav_sha256:master.master_audio.sha256,spoken_sha256:master.spoken_sha256,
    words:['First','second','third'].map((text,i)=>({text,start_sample:i*interval,end_sample:(i+1)*interval}))};
   await panel.getByLabel('Таймкоды слов').setInputFiles({name:'words.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(timing))});
   const apply=panel.getByRole('button',{name:'Заменить метки этим черновиком'});
   await apply.waitFor();
   await panel.getByRole("button",{name:/Слушать · сцена 2/}).click();
   await monitor.evaluate(async (el,expected)=>{if(el.seeking)await new Promise(resolve=>el.addEventListener("seeked",resolve,{once:true}));el.pause();if(el.currentTime<expected-0.05||el.currentTime>expected+0.6)throw Error("Incorrect draft preview")},seconds/3-0.4);
   if(await panel.getByLabel('Diagnostic sample 1').inputValue()!=='1600')throw Error('Draft overwrote mark');
   const protection=panel.getByLabel('Защитить метку 2');
   if(!await protection.isChecked())throw Error('Manual mark not locked');
   await apply.click();
   if(await panel.getByLabel('Diagnostic sample 1').inputValue()!=='1600')throw Error('Protected mark overwritten');
   await protection.uncheck();
   await panel.getByLabel('Таймкоды слов').setInputFiles({name:'words.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(timing))});
   await apply.click();
   if(Number(await panel.getByLabel('Diagnostic sample 1').inputValue())!==interval)throw Error('Word timing not applied');
   await monitor.evaluate(async el=>{
    if(el.readyState<1)await new Promise(resolve=>el.addEventListener('loadedmetadata',resolve,{once:true}));
    el.currentTime=0;
   });
   await panel.getByRole('button',{name:'Сцена 1 с нуля'}).click();
   for(const i of [1,2]){
    await monitor.evaluate((el,t)=>new Promise(resolve=>{
     el.addEventListener('seeked',resolve,{once:true});el.currentTime=t;
    }),i*seconds/3);
    await panel.getByRole('button',{name:'Начало сцены '+(i+1)}).click();
    if(Number(await panel.getByLabel('Diagnostic sample '+i).inputValue())!==i*48000*seconds/3)throw Error('Audio cursor mismatch');
    await panel.locator('section img[alt="shot'+(i+1)+'"]').waitFor();
   }
   await panel.locator('section:has(audio)').screenshot({path:'evidence/sync-'+width+'.png'});
   await panel.getByRole('button',{name:'Создать диагностический MP4'}).click();
   await panel.getByText('Физический диагностический MP4 проверен.').waitFor({timeout:240000});
   const [download]=await Promise.all([page.waitForEvent('download'),panel.getByRole('link',{name:'Скачать MP4'}).click()]);
   const file='evidence/montage-'+width+'.mp4';await download.saveAs(file);
   const sha=createHash('sha256').update(readFileSync(file)).digest('hex');if(!(await panel.textContent()).includes(sha))throw Error('Browser checksum mismatch');
   const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-count_frames','-show_streams','-of','json',file]).toString());
   const v=probe.streams.find(s=>s.codec_type==='video'),a=probe.streams.find(s=>s.codec_type==='audio');
   if(Number(v.nb_read_frames)!==frames||v.width!==vw||v.height!==vh||v.codec_name!=='h264'||a.codec_name!=='aac'||v.avg_frame_rate!=='30/1'||v.start_time!=='0.000000'||Number(v.duration)!==seconds||a.sample_rate!=='48000'||a.channels!==2||Math.abs(Number(a.duration)-seconds)>1/30)throw Error('Physical output mismatch');
   if(mode==='manual-4k-preview'&&(v.color_space!=='bt709'||v.color_primaries!=='bt709'||v.color_transfer!=='bt709'))throw Error('Rec709 tags');
   execFileSync('ffmpeg',['-v','error','-xerror','-i',file,'-f','null','-']);
   if(Number(a.start_time)!==0||Number(a.duration_ts)!==seconds*48000||a.time_base!=='1/48000')throw Error('Master clock mismatch');
   const pcm=path=>execFileSync('ffmpeg',['-v','error','-i',path,'-map','0:a:0','-ac','1','-f','s16le','-'],{maxBuffer:4000000});
   const reference=pcm('fixture/master.wav'),decoded=pcm(file);
   if(decoded.length<reference.length||reference.length!==seconds*96000)throw Error('Missing PCM');
   for(let start=0;start<reference.length;start+=9600){
    let dot=0,x2=0,y2=0;
    for(let j=start;j<start+9600;j+=2){
     const x=reference.readInt16LE(j),y=decoded.readInt16LE(j);
     dot+=x*y;x2+=x*x;y2+=y*y;
    }
    if(x2?dot<0.97*Math.sqrt(x2*y2)||!y2:y2>4800*128*128)throw Error('PCM mismatch at '+start/96000);
   }
   const rgb=execFileSync('ffmpeg',['-v','error','-i',file,'-vf','scale=1:1','-f','rawvideo','-pix_fmt','rgb24','-']);
   if(rgb.length!==frames*3)throw Error('Frame count');for(let i=0;i<frames;i++){const j=Math.floor(i/segment),p=rgb.subarray(i*3,i*3+3);if(p[j]<100||[0,1,2].some(k=>k!==j&&p[j]<=p[k]+50))throw Error('Frame transition mismatch '+i);}
   if(await page.locator('.neon-dashboard-nav button:enabled,.nexus-workspace-content,.nexus-production-workbench').count())throw Error('Legacy gate changed');
   if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1))throw Error('Horizontal overflow');
   await panel.screenshot({path:'evidence/montage-'+width+'.png'});writeFileSync('evidence/ffprobe-'+width+'.json',JSON.stringify(probe,null,2));
   if(external.length||errors.length)throw Error(JSON.stringify({external,errors}));
   results.push({width,sha,frames,seconds,full,mode,resolution:[vw,vh],transitions:[segment,2*segment],artBindings:3,manualPngSelection:false,external,errors,passed:true});
  }finally{await context.close()}
 }
}finally{await browser.close();writeFileSync('evidence/report.json',JSON.stringify(results,null,2))}
