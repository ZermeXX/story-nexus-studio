from pace_pilot import *
def main():
    text=split()[1]
    sentences=re.split(r'(?<=[.!?])\s+(?=[A-Z“"])',text)
    blocks=[]; cur=''
    for sentence in sentences:
        if cur and len((cur+' '+sentence).split())>45:
            blocks.append(cur);cur=''
        cur=(cur+' '+sentence).strip()
    if cur:blocks.append(cur)
    assert len(blocks)>1 and ' '.join(' '.join(blocks).split())==' '.join(text.split())
    speaker=P/'voice-b'/'Histoviva_Male_Voice_Sample_B_EN.wav'
    assert sha(speaker)==VOICE_SHA
    out=P/'chunk-01';out.mkdir()
    (out/'reference.txt').write_text(text)
    metrics=[]
    with wave.open(str(out/'part.wav'),'wb') as w:
        w.setparams((1,2,48000,0,'NONE','not compressed'))
        for i,b in enumerate(blocks):
            native=out/f'native-{i}.wav'; pcm=out/f'block-{i}.wav'
            run(['runtime/build/bin/llama-tts','-m','weights/VoxCPM2-Q8_0.gguf','--mmproj','weights/mmproj-VoxCPM2-BF16.gguf','-ngl','0','-t','4','-n','4096','--seed',str(VOICE_SEED),'--tts-speaker-file',str(speaker),'-p','(Slow, deliberate documentary narration, measured natural phrasing and clear articulation.)'+b,'-o',str(native)],out/f'synthesis-{i}.log')
            run(['ffmpeg','-nostdin','-v','error','-i',str(native),'-ar','48000','-ac','1','-c:a','pcm_s16le',str(pcm)])
            m=inspect(pcm);m.update(words=len(b.split()),reference=b,index=i)
            metrics.append(m)
            with wave.open(str(pcm),'rb') as v:w.writeframes(v.readframes(v.getnframes()))
            native.unlink();pcm.unlink()
    run(['ffmpeg','-v','error','-i',str(out/'part.wav'),'-f','null','-'])
    run(['ffmpeg','-v','error','-i',str(out/'part.wav'),'-ar','16000','-ac','1','-c:a','pcm_s16le',str(out/'asr.wav')])
    run(['whisper/build/bin/whisper-cli','-m','ggml-small.bin','-f',str(out/'asr.wav'),'-l','en','-ng','-nfa','-t','2','-ojf','-of',str(out/'asr')],out/'asr.log')
    hyp=' '.join(s['text'] for s in json.loads((out/'asr.json').read_text())['transcription'])
    (out/'transcript.txt').write_text(hyp)
    a,b=tokens(text),tokens(hyp);m=inspect(out/'part.wav')
    assert m['samples']==sum(x['samples'] for x in metrics)
    m.update(index=1,reference_words=len(text.split()),voice_reference_sha256=VOICE_SHA,seed=VOICE_SEED,reference_sha256=sha(out/'reference.txt'),raw_wer=edit(a,b)/len(a),edit_distance=edit(a,b),blocks=metrics,added_silence_samples=0,time_stretch=False)
    m['actual_wpm']=m['reference_words']*60/m['seconds']
    m['qc_candidate']=130<=m['actual_wpm']<=140 and m['raw_wer']<=.02 and m['clipped']==0
    (out/'report.json').write_text(json.dumps(m,indent=2))
    (out/'asr.wav').unlink()
    print(json.dumps({k:m[k] for k in ['actual_wpm','seconds','raw_wer','edit_distance','clipped','sha256','qc_candidate']}))
if __name__=='__main__':main()
