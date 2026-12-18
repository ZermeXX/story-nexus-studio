"""Physical UHD load acceptance. Synthetic motion is NOT a production film."""
import array, collections, hashlib, importlib.util, json, re, subprocess
from pathlib import Path
spec=importlib.util.spec_from_file_location('exact',Path(__file__).with_name('histoviva-stage5-exact.py'))
exact=importlib.util.module_from_spec(spec);spec.loader.exec_module(exact)
ROOT,RES,MET,HASH,CUTS=exact.ROOT,exact.RES,exact.MET,exact.HASH,exact.CUTS
sha=exact.sha
p=RES/'histoviva-4k-draft.mp4'
report=json.loads((RES/'report.json').read_text())
qc=json.loads((RES/'hcqs-technical-qc.json').read_text())
metrics=json.loads((MET/'resources.json').read_text())
request=json.loads((ROOT/'boundaries.json').read_text())
assert metrics['passed'] and not metrics['leftover_work_directories'] and metrics['initial_free_bytes']>=metrics['required_reserve_bytes']
assert sha(p)==report['output_sha256']==qc['sha256'] and sha(ROOT/'master.wav')==HASH==report['master_audio']['sha256']
assert report['physical_mp4_verified'] and not report['production_ready'] and not report['audio_text_verified'] and report['alignment_status']=='unresolved'
assert report['master_audio']['sample_count']==46080000 and report['master_audio']['bits_per_sample']==24
assert [r['start_frame'] for r in report['ranges']]+[report['ranges'][-1]['end_frame']]==CUTS
assert [(b['start_frame'],b['end_frame']) for b in report['batches']]==[(i,i+300) for i in range(0,28800,300)]
assert len(report['motion_sources'])==3 and report['motion_sources']==request['motion_sources']
for i,m in enumerate(report['motion_sources']):
    assert sha(ROOT/f'motion-{i}.mp4')==m['sha256'] and m['mode']=='repeat-per-piece'
frame=0
for b in report['batches']:
    for piece in b['pieces']:
        assert piece['start_frame']==frame and piece['start_sample']==frame*1600
        frame=piece['end_frame'];assert piece['end_sample']==frame*1600
assert frame==28800
d=json.loads(subprocess.check_output(['ffprobe','-v','error','-count_frames','-show_streams','-of','json',str(p)]))
v=next(s for s in d['streams'] if s['codec_type']=='video')
a=next(s for s in d['streams'] if s['codec_type']=='audio')
assert (v['codec_name'],v['width'],v['height'],v['avg_frame_rate'],v['nb_read_frames'])==('h264',3840,2160,'30/1','28800')
assert float(v['start_time'])==float(a['start_time'])==0 and float(v['duration'])==float(a['duration'])==960
assert all(v[k]=='bt709' for k in ['color_space','color_primaries','color_transfer'])
assert a['codec_name']=='aac' and a['sample_rate']=='48000' and a['channels']==2
assert sha(RES/'hcqs-technical-qc.json')==report['technical_qc']['report_sha256']
assert qc['decoded_frames']==28800 and qc['packet_measurements']['video_pts_cfr'] and qc['packet_measurements']['audio_pts_contiguous']
# Every native frame is decoded; the small representation keeps independent verification bounded.
# The 384x216 top-left marker identifies the expected shot even at non-batch-aligned cuts.
cmd=['ffmpeg','-v','error','-xerror','-i',str(p),'-map','0:v:0','-vf','scale=32:18:flags=area','-fps_mode','passthrough','-f','rawvideo','-pix_fmt','rgb24','-']
prev=None;moving=[0,0,0];counts=[0,0,0];touched={}
with subprocess.Popen(cmd,stdout=subprocess.PIPE) as proc:
    for i in range(28800):
        data=proc.stdout.read(32*18*3)
        assert len(data)==32*18*3,i
        j=0 if i<CUTS[1] else 1 if i<CUTS[2] else 2
        rgb=data[:3]
        assert rgb[j]>90 and all(rgb[j]>rgb[k]+45 for k in range(3) if k!=j),(i,list(rgb))
        counts[j]+=1
        if i in {x+y for x in CUTS[1:-1] for y in (-1,0,1)}:touched[str(i)]=list(rgb)
        # Check that the decoded image area actually moves; exclude the marker and shot cuts.
        core=data[32*3*3:]
        if prev is not None and i not in CUTS and sum(abs(x-y) for x,y in zip(core,prev))>100:
            moving[j]+=1
        prev=core
    assert proc.stdout.read(1)==b'' and proc.wait()==0
assert all(m>0.80*n for m,n in zip(moving,counts)),(moving,counts)
audio=exact.audio_check(p,ROOT/'master.wav',960)
# Scan original H.264 stream as Annex B (bounded streaming, no re-encode).
pattern=re.compile(rb'\x00\x00(?:\x00)?\x01(.)',re.S)
nal=collections.Counter();carry=b''
with subprocess.Popen(['ffmpeg','-v','error','-xerror','-i',str(p),'-map','0:v:0','-c:v','copy','-bsf:v','h264_mp4toannexb','-f','h264','-'],stdout=subprocess.PIPE) as proc:
    while True:
        block=proc.stdout.read(1024*1024)
        if not block:break
        data=carry+block
        for match in pattern.finditer(data):
            if match.end()>len(carry):nal[match.group(1)[0]&31]+=1
        carry=data[-4:]
    assert proc.wait()==0
assert nal[12]==0 and nal[1]+nal[5]>=28800,nal
out={'passed':qc['technical_profile_pass'] is True and all(qc['checks'].values()),'frames':28800,'cuts':CUTS,'manual_correction_frames':3,'duration_seconds':960,'master_sha256':HASH,'mp4_sha256':sha(p),'output_bytes':p.stat().st_size,'technical_qc':report['technical_qc'],'measured_video_bitrate_bps':qc['packet_measurements']['measured_video_bitrate_bps'],'audio':audio,'moving_frames_per_shot':moving,'frames_per_shot':counts,'cut_markers':touched,'nal_counts':dict(nal),'resources':metrics,'production_ready':False,'fixture':'Synthetic native dynamic codec-load pattern repeated per bounded piece; not documentary footage'}
(RES/'stage5-motion-independent.json').write_text(json.dumps(out,indent=2))
print(json.dumps(out,indent=2))
assert out['passed'],qc['blocked_checks']
print('STAGE5_DYNAMIC_FULL_TECHNICAL_PASS')
