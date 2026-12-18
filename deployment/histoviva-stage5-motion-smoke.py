import json,subprocess
from pathlib import Path
root=Path('motion-pilot-evidence')
r=json.loads((root/'report.json').read_text())
q=json.loads((root/'hcqs-technical-qc.json').read_text())
assert q['technical_profile_pass'] and all(q['checks'].values()) and q['decoded_frames']==360,q['blocked_checks']
assert [x['start_frame'] for x in r['ranges']]==[0,155,302] and r['frames']==360 and len(r['motion_sources'])==3 and not r['production_ready']
p=root/'histoviva-4k-draft.mp4'
cmd=['ffmpeg','-v','error','-xerror','-i',str(p),'-map','0:v:0','-vf','scale=32:18:flags=area','-fps_mode','passthrough','-f','rawvideo','-pix_fmt','rgb24','-']
prev=None;moving=0
with subprocess.Popen(cmd,stdout=subprocess.PIPE) as proc:
    for i in range(360):
        b=proc.stdout.read(32*18*3);assert len(b)==32*18*3
        j=0 if i<155 else 1 if i<302 else 2
        rgb=b[:3]
        assert rgb[j]>90 and all(rgb[j]>rgb[k]+45 for k in range(3) if k!=j),(i,list(rgb))
        core=b[32*3*3:]
        if prev is not None and sum(abs(x-y) for x,y in zip(core,prev))>100:moving+=1
        prev=core
    assert proc.stdout.read(1)==b'' and proc.wait()==0
assert moving>288,moving
print('MOTION_SMOKE_PASS',q['packet_measurements']['measured_video_bitrate_bps'],'moving frames',moving)
