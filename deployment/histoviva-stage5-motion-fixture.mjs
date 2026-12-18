// Build new synthetic dynamic inputs without mutating the original ZIP or WAV.
import {readFileSync,writeFileSync,statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
const root=process.argv[2];if(!root)throw Error('Fixture directory required');
const sha=b=>createHash('sha256').update(b).digest('hex');
const read=n=>JSON.parse(readFileSync(join(root,n),'utf8'));
const write=(n,v)=>writeFileSync(join(root,n),JSON.stringify(v));
const raw=read('project.json'),art=read('art.json'),request=read('boundaries.json');
if(raw.sha256!==sha(JSON.stringify(raw.content))||art.sha256!==sha(JSON.stringify(art.content)))throw Error('Original fixture envelope');
const shots=raw.content.payload.production.narrative_scenes.flatMap(s=>s.shots);
if(shots.length!==3||art.content.assets.length!==3||JSON.stringify(request.boundaries.map(b=>b.sample/1600))!=='[0,9005,18002]')throw Error('Unexpected exact fixture');
if(sha(readFileSync(join(root,'master.wav')))!=='a3dea8f0c76c090cddbefbf0b7113aa1f1d7cb95389571aa6b537b5149b0fd67')throw Error('Master changed');
const motion=[];
for(const [i,color] of ['red','green','blue'].entries()){
 const shot=shots[i],entry=art.content.assets.find(a=>a.id===shot.asset_id);
 if(!entry||entry.metadata.sha256!==shot.sha256)throw Error('Original art binding');
 const clip=join(root,'motion-'+i+'.mp4'),png=join(root,'motion-'+i+'.png');
 // Native moving codec-load pattern. No noise, minimum bitrate, or filler.
 // Color marker in corner identifies every physical frame at exact cuts.
 const flip=['','hflip,','vflip,'][i];
 const vf=flip+'drawbox=x=0:y=0:w=384:h=216:color='+color+':t=fill,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709';
 execFileSync('ffmpeg',['-v','error','-xerror','-nostdin','-f','lavfi','-i','testsrc2=size=3840x2160:rate=30:duration=10','-vf',vf,'-an','-c:v','libx264','-preset','veryfast','-threads','4','-crf','16','-maxrate','46M','-bufsize','92M','-pix_fmt','yuv420p','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-movflags','+faststart',clip],{stdio:'inherit'});
 execFileSync('ffmpeg',['-v','error','-xerror','-nostdin','-i',clip,'-map','0:v:0','-frames:v','1','-pix_fmt','rgb24','-threads','1',png],{stdio:'inherit'});
 const pixels=readFileSync(png),imageSha=sha(pixels),clipBytes=statSync(clip).size;
 if(clipBytes>64*1024*1024)throw Error('Motion fixture too large');
 // Explicitly replace the test image with the actual decoded clip first frame.
 Object.assign(entry,{name:'motion-'+i+'.png',size:pixels.length,sha256:imageSha,base64:pixels.toString('base64')});
 Object.assign(entry.metadata,{sha256:imageSha,byteSize:pixels.length});
 Object.assign(shot,{sha256:imageSha,sources:['Local FFmpeg testsrc2, synthetic codec-load pattern'],rights_evidence:'Self-generated test pattern only',review_evidence:'Synthetic test only; not a reviewed film'});
 motion.push({shot_id:shot.shot_id,asset_id:shot.asset_id,image_sha256:imageSha,sha256:sha(readFileSync(clip)),bytes:clipBytes,mode:'repeat-per-piece',source:'Local FFmpeg testsrc2; colored cut marker; self-generated technical fixture',rights_evidence:'Self-generated synthetic technical fixture only'});
}
raw.sha256=sha(JSON.stringify(raw.content));art.sha256=sha(JSON.stringify(art.content));
request.motion_sources=motion;
write('project.json',raw);write('art.json',art);write('boundaries.json',request);
console.log(JSON.stringify({synthetic:true,source:'native dynamic testsrc2, no noise or filler',master:request.wav_sha256,cuts:request.boundaries.map(b=>b.sample/1600),motion,production_ready:false}));
