import json, pathlib, subprocess, hashlib
out=pathlib.Path("v11-fixtures"); out.mkdir(exist_ok=True)
def run(*args): subprocess.run(args,check=True)
for name,size,hz in [("landscape","1920x1080",440),("portrait","1080x1920",660),("loop","1280x720",880)]:
 p=out/(name+".mp4")
 run("ffmpeg","-y","-v","error","-f","lavfi","-i",f"testsrc2=size={size}:rate=24","-f","lavfi","-i",f"sine=frequency={hz}:sample_rate=48000","-t","2","-c:v","libx264","-threads","2","-pix_fmt","yuv420p","-c:a","aac",str(p))
 run("ffmpeg","-v","error","-xerror","-i",str(p),"-f","null","-")
 run("ffmpeg","-y","-v","error","-f","lavfi","-i",f"sine=frequency={hz}:sample_rate=48000","-t","2",str(out/(name+".wav")))
(out/"captions.srt").write_text("1\n00:00:00,000 --> 00:00:01,000\nSynthetic scene\n\n2\n00:00:01,000 --> 00:00:02,000\nSecond cue\n")
for name,asset,count,seconds in [("documentary","landscape",12,10),("shorts","portrait",6,10),("ambient","loop",1800,2),("stress","landscape",300,2),("recovery","landscape",3,2)]:
 (out/(name+".json")).write_text(json.dumps({"fixtureFormat":1,"id":name,"scenes":[{"id":i,"asset":asset+".mp4","durationSeconds":seconds,"repeatSource":True} for i in range(count)],"audio":asset+".wav","captions":"captions.srt","recoveryScenario":name=="recovery"},indent=2))
(out/"SHA256SUMS").write_text("".join(f"{hashlib.sha256(p.read_bytes()).hexdigest()}  {p.name}\n" for p in sorted(out.iterdir()) if p.is_file() and p.name!="SHA256SUMS"))
