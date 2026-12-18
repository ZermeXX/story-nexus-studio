"""Physical acceptance for previous browser preflight's synthetic 16-min fixture.
No change to production runner, reserve, validator, or release gates.
"""
import array, hashlib, json, math, subprocess, sys, wave, zipfile
from pathlib import Path

ROOT=Path('fixture'); RES=Path('evidence'); MET=Path('metrics')
HASH='a3dea8f0c76c090cddbefbf0b7113aa1f1d7cb95389571aa6b537b5149b0fd67'
CUTS=[0,9005,18002,28800]
def sha(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def prepare(zip_path):
    assert sha(zip_path)=='4aa6d4b7a1a75082a4d7c37c138e0ee6cbbf5d397e0ca22977081af783103ed1'
    ROOT.mkdir()
    expected={'project.json','boundaries.json','art.json','seed.s16le'}
    with zipfile.ZipFile(zip_path) as z:
        assert set(z.namelist())==expected and len(z.namelist())==4 and z.testzip() is None
        for name in sorted(expected):
            (ROOT/name).write_bytes(z.read(name))
    pcm=(ROOT/'seed.s16le').read_bytes()
    assert len(pcm)==934400 and sha(ROOT/'seed.s16le')=='430d334537f108a08311bc18d1f183fe8749e03efab5797779e3e3971c878863'
    vals=array.array('h',pcm)
    assert sys.byteorder=='little'
    s24=b''.join((x*256).to_bytes(3,'little',signed=True) for x in vals)
    block=s24*6+bytes(60*48000*3-len(s24)*6)
    with wave.open(str(ROOT/'master.wav'),'wb') as w:
        w.setparams((1,3,48000,0,'NONE','not compressed'))
        for _ in range(16):w.writeframesraw(block)
    assert sha(ROOT/'master.wav')==HASH
    print('EXACT_PREVIOUS_BROWSER_WAV_RECONSTRUCTED',HASH)

def audio_check(p,master,seconds):
    # Compare all decoded PCM seconds against the exact original clock. AAC is lossy;
    # compare correlation and activity, never assert identical decoded samples.
    a=['ffmpeg','-v','error','-xerror','-i',str(p),'-map','0:a:0','-ac','1','-ar','48000','-f','s16le','-']
    b=['ffmpeg','-v','error','-xerror','-i',str(master),'-ac','1','-ar','48000','-f','s16le','-']
    min_corr=1.; active=0; silent=0; min_ratio=100.; max_ratio=0.; active10=0; cuts={}
    def chunk(p,n):
        d=p.stdout.read(n);assert len(d)==n;return array.array('h',d)
    with subprocess.Popen(a,stdout=subprocess.PIPE) as x, subprocess.Popen(b,stdout=subprocess.PIPE) as y:
        for i in range(seconds):
            actual=chunk(x,96000); expected=chunk(y,96000)
            u=expected[::4];v=actual[::4]
            e=sum(t*t for t in u);f=sum(t*t for t in v)
            if e/len(u)>100**2:
                corr=sum(s*t for s,t in zip(u,v))/math.sqrt(e*f) if f else 0
                assert corr>=.95,(i,corr)
                min_corr=min(min_corr,corr);active+=1
                if any(abs(i-c/30)<=2 for c in CUTS[1:-1]):cuts[str(i)]=corr
            else:
                assert f/len(v)<200**2,(i,f/len(v))
                silent+=1
            for k in range(0,len(u),120):
                es=sum(t*t for t in u[k:k+120])/120
                fs=sum(t*t for t in v[k:k+120])/120
                if es>=300**2:
                    ratio=math.sqrt(fs/es);assert .30<=ratio<=3,(i,k,ratio)
                    min_ratio=min(min_ratio,ratio);max_ratio=max(max_ratio,ratio);active10+=1
        assert y.stdout.read(1)==b'' and y.wait()==0
        tail=x.stdout.read(4097);assert len(tail)<=4096 and x.stdout.read(1)==b'' and x.wait()==0
    return {'active_seconds':active,'quiet_seconds':silent,'min_active_correlation':min_corr,'active_10ms_windows':active10,'min_active_rms_ratio':min_ratio,'max_active_rms_ratio':max_ratio,'cut_neighborhood_correlations':cuts,'decoded_tail_bytes':len(tail)}

def verify():
    p=RES/'histoviva-4k-draft.mp4'
    report=json.loads((RES/'report.json').read_text())
    qc=json.loads((RES/'hcqs-technical-qc.json').read_text())
    m=json.loads((MET/'resources.json').read_text())
    assert m['passed'] and not m['leftover_work_directories'] and m['initial_free_bytes']>=m['required_reserve_bytes']
    assert sha(p)==report['output_sha256'] and sha(ROOT/'master.wav')==HASH==report['master_audio']['sha256']
    assert report['physical_mp4_verified'] and not report['production_ready'] and not report['audio_text_verified'] and report['alignment_status']=='unresolved'
    assert report['master_audio']['sample_count']==46080000 and report['master_audio']['bits_per_sample']==24
    assert [r['start_frame'] for r in report['ranges']]+[report['ranges'][-1]['end_frame']]==CUTS
    assert [(b['start_frame'],b['end_frame']) for b in report['batches']]==[(i,i+300) for i in range(0,28800,300)]
    frame=0
    for b in report['batches']:
        for piece in b['pieces']:
            assert piece['start_frame']==frame and piece['start_sample']==frame*1600
            frame=piece['end_frame'];assert piece['end_sample']==frame*1600
    assert frame==28800
    v,a=None,None
    data=json.loads(subprocess.check_output(['ffprobe','-v','error','-count_frames','-show_streams','-of','json',str(p)]))
    v=next(s for s in data['streams'] if s['codec_type']=='video');a=next(s for s in data['streams'] if s['codec_type']=='audio')
    assert (v['codec_name'],v['width'],v['height'],v['avg_frame_rate'],v['nb_read_frames'])==('h264',3840,2160,'30/1','28800')
    assert float(v['start_time'])==float(a['start_time'])==0 and float(v['duration'])==float(a['duration'])==960
    assert all(v[k]=='bt709' for k in ['color_space','color_primaries','color_transfer'])
    assert a['codec_name']=='aac' and a['sample_rate']=='48000' and a['channels']==2
    assert sha(RES/'hcqs-technical-qc.json')==report['technical_qc']['report_sha256']
    assert report['technical_qc']['status'] in ['technical_profile_pass','technical_profile_blocked']
    # Physical full frame decode. Exact zero-based transition frames, including manual +3 cut.
    cmd=['ffmpeg','-v','error','-xerror','-i',str(p),'-map','0:v:0','-vf','scale=1:1','-f','rawvideo','-pix_fmt','rgb24','-']
    with subprocess.Popen(cmd,stdout=subprocess.PIPE) as proc:
        for i in range(28800):
            rgb=proc.stdout.read(3);j=0 if i<CUTS[1] else 1 if i<CUTS[2] else 2
            assert len(rgb)==3 and rgb[j]>100 and all(rgb[j]>rgb[k]+50 for k in range(3) if k!=j),(i,list(rgb))
        assert proc.stdout.read(1)==b'' and proc.wait()==0
    audio=audio_check(p,ROOT/'master.wav',960)
    out={'passed':True,'frames':28800,'cuts':CUTS,'manual_correction_frames':3,'duration_seconds':960,'master_sha256':HASH,'mp4_sha256':sha(p),'output_bytes':p.stat().st_size,'technical_qc':report['technical_qc'],'audio':audio,'resources':m,'production_ready':False}
    (RES/'stage5-independent.json').write_text(json.dumps(out,indent=2))
    print('STAGE5_FULL_PHYSICAL_DRAFT_PASS')
if __name__=='__main__':
    if len(sys.argv)==3 and sys.argv[1]=='prepare':prepare(Path(sys.argv[2]))
    elif len(sys.argv)==2 and sys.argv[1]=='verify':verify()
    else:raise SystemExit('Usage: verify.py prepare fixture.zip | verify')
