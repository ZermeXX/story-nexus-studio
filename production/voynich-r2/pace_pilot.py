import hashlib, json, pathlib, re, sys, wave, subprocess, time, array, shutil
from pathlib import Path
P=Path('private')
VOICE_SHA='a1f9ec43fbb234904ed66a76fb2b6810813e774647fe9e0ac43213b7d430a516'
VOICE_SEED=20261222
EXPECTED='d3e7dbd6c37f05bf5fa6f04b40a984c655e9fa062ec0da5cb7e62cbcee070cae'
def sha(p): return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def split():
    raw=(P/'narration.txt').read_bytes()
    assert hashlib.sha256(raw).hexdigest()==EXPECTED
    s=raw.decode()
    paragraphs=re.findall(r'\S.*?(?:\n\n|\Z)',s,re.S)
    chunks=[]; cur=''
    for x in paragraphs:
        if cur and len((cur+x).split())>245: chunks.append(cur);cur=''
        cur+=x
    if cur:chunks.append(cur)
    assert len(chunks)==11 and ''.join(chunks)==s and len(s.split())==2475
    return chunks
def run(cmd, log=None):
    if log:
        with open(log,'wb') as f: result=subprocess.run(cmd,stdout=f,stderr=subprocess.STDOUT)
        if result.returncode: raise RuntimeError('Private media subprocess failed; see encrypted evidence') from None
    else:
        result=subprocess.run(cmd,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        if result.returncode: raise RuntimeError('Media subprocess failed') from None
def tokens(s):return re.findall(r"[a-z0-9]+(?:'[a-z]+)?",s.lower().replace('’',"'"))
def edit(a,b):
    d=list(range(len(b)+1))
    for i,x in enumerate(a,1):
        q=[i]
        for j,y in enumerate(b,1):q.append(min(q[-1]+1,d[j]+1,d[j-1]+(x!=y)))
        d=q
    return d[-1]
def inspect(p):
    with wave.open(str(p),'rb') as w:
        assert (w.getframerate(),w.getnchannels(),w.getsampwidth(),w.getcomptype())==(48000,1,2,'NONE')
        samples=array.array('h',w.readframes(w.getnframes()))
        if sys.byteorder!='little':samples.byteswap()
        n=len(samples)
        return dict(samples=n,seconds=n/48000,peak=max(abs(x) for x in samples),clipped=sum(abs(x)>=32767 for x in samples),sha256=sha(p))
def produce(i):
    speaker=P/'voice-b'/'Histoviva_Male_Voice_Sample_B_EN.wav'
    if sha(speaker)!=VOICE_SHA: raise RuntimeError('Approved Voice B SHA-256 mismatch')
    chunks=split(); text=chunks[i]; out=P/f'chunk-{i:02d}';out.mkdir()
    (out/'reference.txt').write_text(text)
    start=time.monotonic()
    cmd=['runtime/build/bin/llama-tts','-m','weights/VoxCPM2-Q8_0.gguf','--mmproj','weights/mmproj-VoxCPM2-BF16.gguf','-ngl','0','-t','4','-n','4096','--seed',str(VOICE_SEED),'--tts-speaker-file',str(speaker),'-p','(Very slow, deliberate documentary narration, approximately 135 words per minute, measured natural phrasing and clear articulation. Preserve the reference speaker identity. Do not speak these instructions.)'+text,'-o',str(out/'native.wav')]
    run(['/usr/bin/time','-v','-o',str(out/'resources.txt')]+cmd,out/'synthesis.log')
    synth_seconds=time.monotonic()-start
    run(['ffmpeg','-nostdin','-v','error','-i',str(out/'native.wav'),'-ar','48000','-ac','1','-c:a','pcm_s16le',str(out/'part.wav')])
    run(['ffmpeg','-v','error','-i',str(out/'part.wav'),'-f','null','-'])
    run(['ffmpeg','-v','error','-i',str(out/'part.wav'),'-ar','16000','-ac','1','-c:a','pcm_s16le',str(out/'asr.wav')])
    run(['whisper/build/bin/whisper-cli','-m','ggml-small.bin','-f',str(out/'asr.wav'),'-l','en','-ng','-nfa','-t','2','-ojf','-of',str(out/'asr')],out/'asr.log')
    hyp=' '.join(s['text'] for s in json.loads((out/'asr.json').read_text())['transcription'])
    (out/'transcript.txt').write_text(hyp)
    a,b=tokens(text),tokens(hyp); edits=edit(a,b)
    m=inspect(out/'part.wav')
    m.update(voice_reference_sha256=VOICE_SHA,seed=VOICE_SEED,index=i,reference_words=len(text.split()),token_count=len(a),recognized_tokens=len(b),edit_distance=edits,raw_wer=edits/len(a),synthesis_wall_seconds=synth_seconds,reference_sha256=sha(out/'reference.txt'))
    (out/'report.json').write_text(json.dumps(m,indent=2))
    (out/'native.wav').unlink();(out/'asr.wav').unlink()
    print(f'Chunk {i+1}/11: physical PCM and independent ASR created.')
def assemble():
    chunks=split(); final=P/'master'; final.mkdir()
    wav=final/'The_Voynich_Manuscript_R2_Master_EN.wav'
    metrics=[]; ref=[]; hyp=[]
    with wave.open(str(wav),'wb') as w:
        w.setparams((1,2,48000,0,'NONE','not compressed'))
        for i,text in enumerate(chunks):
            q=P/f'chunk-{i:02d}'
            r=json.loads((q/'report.json').read_text())
            assert r['voice_reference_sha256']==VOICE_SHA and r['seed']==VOICE_SEED
            assert (q/'reference.txt').read_text()==text
            assert sha(q/'part.wav')==r['sha256']
            assert inspect(q/'part.wav')['samples']==r['samples']
            if i:w.writeframes(b'\0'*(2*int(48000*0.6)))
            with wave.open(str(q/'part.wav'),'rb') as v:w.writeframes(v.readframes(v.getnframes()))
            metrics.append(r);ref.append(text);hyp.append((q/'transcript.txt').read_text())
    assert ''.join(ref)==(P/'narration.txt').read_text()
    m=inspect(wav);assert m['samples']==sum(r['samples'] for r in metrics)+10*28800
    with (final/'ffprobe.json').open('wb') as f:subprocess.run(['ffprobe','-v','error','-show_format','-show_streams','-of','json',str(wav)],stdout=f,check=True)
    run(['ffmpeg','-v','error','-i',str(wav),'-f','null','-'])
    (final/'reference.txt').write_text(''.join(ref));(final/'transcript.txt').write_text('\n'.join(hyp))
    a=tokens(''.join(ref));b=tokens(' '.join(hyp))
    m.update(revision=2,source_sha256=EXPECTED,reference_words=2475,target_wpm=135,actual_wpm=2475*60/m['seconds'],raw_wer=edit(a,b)/len(a),raw_word_errors=edit(a,b),inter_chunk_pause_seconds=0.6,pcm='48000 Hz mono signed 16-bit',segments=metrics,voice='Histoviva Male Voice B / VoxCPM2 Q8_0 CPU',voice_reference_sha256=VOICE_SHA,seed=VOICE_SEED,asr='Whisper Small CPU without prompt',pronunciation_review_required=['Voynich','Beinecke','Horcicky','Barschius','Marci','Kircher','Rudolf'],audio_text_verified=False,alignment_status='unresolved',acceptance='candidate; pace, completeness and pronunciation require review; no artistic PASS inferred',full_decode='PASS',pace_delta_percent=(2475*60/m['seconds']/135-1)*100)
    m['pace_pass']=130<=m['actual_wpm']<=140
    m['production_master_accepted']=False
    m['qc_candidate']=m['pace_pass'] and m['clipped']==0 and m['raw_wer']<=0.02
    m['owner_listening_required']=True
    m['time_stretch']=False
    (final/'verification.json').write_text(json.dumps(m,indent=2))
    (final/'SHA256SUMS.txt').write_text(f"{m['sha256']}  {wav.name}\n")
    print('Master candidate physically assembled and decoded. Pace gate:',m['pace_pass'],'; ASR candidate gate:',m['qc_candidate'],'; owner acceptance pending.')
if __name__=='__main__':
    produce(1)
    p=P/'chunk-01'/'report.json'
    m=json.loads(p.read_text())
    m['actual_wpm']=m['reference_words']*60/m['seconds']
    m['pace_pass']=130<=m['actual_wpm']<=140
    m['qc_candidate']=m['pace_pass'] and m['raw_wer']<=0.02 and m['clipped']==0
    m['time_stretch']=False
    m['method']='experimental combined style instruction and exact speaker reference'
    p.write_text(json.dumps(m,indent=2))
    print(json.dumps({k:m[k] for k in ['actual_wpm','seconds','raw_wer','edit_distance','clipped','sha256','pace_pass','qc_candidate']}))
