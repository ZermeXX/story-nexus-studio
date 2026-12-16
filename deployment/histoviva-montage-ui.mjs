import {chromium} from 'playwright';
import {build} from 'esbuild';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const origin='http://127.0.0.1:3000',fixture=JSON.parse(readFileSync('fixture/project.json','utf8'));
const bundle=await build({stdin:{contents:"export {ProjectStorage,openProjectDatabase} from './src/utils/projectStorage';",resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,format:'iife',globalName:'MontageFixture',platform:'browser'});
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
   await page.evaluate(async ({f,wav})=>{const A=window.MontageFixture,s=new A.ProjectStorage(await A.openProjectDatabase());try{const {histoviva_master:master,...payload}=f.content.payload;await s.createProject(f.content.project,payload);await s.bindHistovivaMaster(f.content.project.projectId,f.content.project.revision,master.spoken_text,master.normalization_map,new Blob([Uint8Array.from(wav)],{type:'audio/wav'}));await s.setActiveProject('histoviva',f.content.project.projectId)}finally{s.close()}},{f:fixture,wav:Array.from(readFileSync('fixture/master.wav'))});
   await page.reload();await page.locator('#crown-splash').waitFor({state:'detached'});
   const panel=page.locator('[data-histoviva-montage-diagnostic]');await panel.locator('summary').click();
   await panel.getByLabel('Diagnostic WAV').setInputFiles('fixture/master.wav');
   for(let i=0;i<3;i++){await panel.getByLabel('Diagnostic PNG '+i).setInputFiles('fixture/still-'+i+'.png');await panel.getByLabel('Diagnostic word '+i).selectOption(['word:0:5','word:6:12','word:13:18'][i]);await panel.getByLabel('Diagnostic sample '+i).fill(String(i*48000));}
   await panel.getByRole('button',{name:'Создать диагностический MP4'}).click();
   await panel.getByText('Физический диагностический MP4 проверен.').waitFor({timeout:240000});
   const [download]=await Promise.all([page.waitForEvent('download'),panel.getByRole('link',{name:'Скачать MP4'}).click()]);
   const file='evidence/montage-'+width+'.mp4';await download.saveAs(file);
   const sha=createHash('sha256').update(readFileSync(file)).digest('hex');if(!(await panel.textContent()).includes(sha))throw Error('Browser checksum mismatch');
   const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-count_frames','-show_streams','-of','json',file]).toString());
   const v=probe.streams.find(s=>s.codec_type==='video'),a=probe.streams.find(s=>s.codec_type==='audio');
   if(v.nb_read_frames!=='90'||v.avg_frame_rate!=='30/1'||v.start_time!=='0.000000'||v.duration!=='3.000000'||a.sample_rate!=='48000'||a.channels!==2||a.duration!=='3.000000')throw Error('Physical output mismatch');
   execFileSync('ffmpeg',['-v','error','-xerror','-i',file,'-f','null','-']);
   const rgb=execFileSync('ffmpeg',['-v','error','-i',file,'-vf','scale=1:1','-f','rawvideo','-pix_fmt','rgb24','-']);
   if(rgb.length!==270)throw Error('Frame count');for(let i=0;i<90;i++){const j=Math.floor(i/30),p=rgb.subarray(i*3,i*3+3);if(p[j]<100||[0,1,2].some(k=>k!==j&&p[j]<=p[k]+50))throw Error('Frame transition mismatch '+i);}
   if(await page.locator('.neon-dashboard-nav button:enabled,.nexus-workspace-content,.nexus-production-workbench').count())throw Error('Legacy gate changed');
   if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1))throw Error('Horizontal overflow');
   await panel.screenshot({path:'evidence/montage-'+width+'.png'});writeFileSync('evidence/ffprobe-'+width+'.json',JSON.stringify(probe,null,2));
   if(external.length||errors.length)throw Error(JSON.stringify({external,errors}));
   results.push({width,sha,frames:90,external,errors,passed:true});
  }finally{await context.close()}
 }
}finally{await browser.close();writeFileSync('evidence/report.json',JSON.stringify(results,null,2))}
