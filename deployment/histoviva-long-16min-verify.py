"""Independent full-length verification, streaming decoded samples/frames."""
import array, hashlib, json, math, subprocess
from pathlib import Path
p=Path('evidence/histoviva-4k-draft.mp4')
r=json.loads(Path('evidence/report.json').read_text())
m=json.loads(Path('metrics/resources.json').read_text())
assert m['passed'] and not m['leftover_work_directories'] and m['samples']>0
probe=json.loads(subprocess.check_output(['ffprobe','-v','error','-count_frames','-show_streams','-of','json',str(p)]))
v=next(s for s in probe['streams'] if s['codec_type']=='video')
a=next(s for s in probe['streams'] if s['codec_type']=='audio')
assert (v['width'],v['height'],v['avg_frame_rate'],v['nb_read_frames'],v['codec_name'])==(3840,2160,'30/1','28800','h264')
assert all(v[k]=='bt709' for k in ['color_space','color_primaries','color_transfer'])
assert float(v['start_time'])==0 and float(v['duration'])==960
assert a['codec_name']=='aac' and a['sample_rate']=='48000' and a['channels']==2 and abs(float(a['duration'])-960)<=1/30
assert r['physical_mp4_verified'] and not r['production_ready'] and not r['audio_text_verified'] and r['alignment_status']=='unresolved'
assert r['master_audio']['sample_count']==46080000 and r['master_audio']['bits_per_sample']==24 and r['master_audio']['channels']==1
with Path('fixture/master.wav').open('rb') as f: assert hashlib.file_digest(f,'sha256').hexdigest()==r['master_audio']['sha256']
with p.open('rb') as f: assert hashlib.file_digest(f,'sha256').hexdigest()==r['output_sha256']
assert [(b['start_frame'],b['end_frame']) for b in r['batches']]==[(i,i+300) for i in range(0,28800,300)]
frame=0
for b in r['batches']:
    for piece in b['pieces']:
        assert piece['start_frame']==frame and piece['start_sample']==frame*1600
        frame=piece['end_frame']
        assert piece['end_sample']==frame*1600
assert frame==28800
# Full video decode, every frame checked, not just sampled cuts.
cmd=['ffmpeg','-v','error','-xerror','-i',str(p),'-map','0:v:0','-vf','scale=1:1','-f','rawvideo','-pix_fmt','rgb24','-']
with subprocess.Popen(cmd,stdout=subprocess.PIPE) as proc:
    for i in range(28800):
        x=proc.stdout.read(3)
        j=0 if i<9570 else 1 if i<19230 else 2
        assert len(x)==3 and x[j]>100 and all(x[j]>x[k]+50 for k in range(3) if k!=j),i
    assert proc.stdout.read(1)==b''
    assert proc.wait()==0
# Full audio decode in 10 ms windows, with no silence at any internal boundary.
# AAC may contain up to one extra coded frame; expected timeline has exactly 960 seconds.
cmd=['ffmpeg','-v','error','-xerror','-i',str(p),'-map','0:a:0','-ac','1','-ar','48000','-f','s16le','-']
min_rms=float('inf'); max_rms=0; windows=0; tone_checks=[]
with subprocess.Popen(cmd,stdout=subprocess.PIPE) as proc:
    for i in range(96000):
        data=proc.stdout.read(960)
        assert len(data)==960,i
        x=array.array('h',data)
        rms=math.sqrt(sum(s*s for s in x)/480)
        if i>0 and i<95999:
            assert rms>100,(i,rms)
            min_rms=min(min_rms,rms);max_rms=max(max_rms,rms)
        if i%100==50:
            expected=440 if i<31900 else 660 if i<64100 else 880
            hz=sum(1 for left,right in zip(x,x[1:]) if left<=0<right)*100
            assert abs(hz-expected)<=110,(i,hz,expected)
            tone_checks.append({'window':i,'hz_approx':hz})
        windows+=1
    tail=proc.stdout.read(4097)
    assert len(tail)<=4096 and proc.stdout.read(1)==b''
    assert proc.wait()==0
Path('evidence/full-independent.json').write_text(json.dumps({'passed':True,'duration_seconds':960,'decoded_frames':28800,'transitions':[9570,19230],'batches':96,'decoded_audio_windows':windows,'min_interior_rms':min_rms,'max_interior_rms':max_rms,'tone_checks':tone_checks,'source_pcm24_sha256':r['master_audio']['sha256'],'output_sha256':r['output_sha256'],'video_bitrate':v.get('bit_rate'),'resource_measurements':m},indent=2))
print('FULL_16MIN_UHD_PASS')
