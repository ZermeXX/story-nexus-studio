"""Measure the actual render process group. Linux-only CI harness, no engine changes."""
import json, os, signal, subprocess, sys, time
from pathlib import Path
if len(sys.argv)<4: raise SystemExit("usage: monitor.py metrics.json output-parent command...")
metrics,parent=Path(sys.argv[1]),Path(sys.argv[2])
metrics.parent.mkdir(parents=True,exist_ok=True)
def free():
    s=os.statvfs(parent)
    return s.f_bavail*s.f_frsize
def rss_group(group):
    total=0
    for path in Path('/proc').iterdir():
        if not path.name.isdigit(): continue
        try:
            stat=(path/'stat').read_text().rsplit(')',1)[1].split()
            if int(stat[2])!=group: continue
            for line in (path/'status').read_text().splitlines():
                if line.startswith('VmRSS:'):
                    total+=int(line.split()[1])*1024
                    break
        except (OSError,ValueError,IndexError): pass
    return total
def work_bytes():
    total=0
    for top in list(parent.glob('.nexus-long-*'))+[parent/'evidence']:
        if not top.exists(): continue
        for root,dirs,files in os.walk(top,followlinks=False):
            for name in files:
                try: total+=(Path(root)/name).lstat().st_blocks*512
                except OSError: pass
    return total
initial=free()
reserve=1200*6500000*5+512*1024*1024
report={'initial_free_bytes':initial,'required_reserve_bytes':reserve,'sampling_interval_seconds':2,'peak_sampled_process_group_rss_bytes':0,'peak_sampled_work_allocated_bytes':0,'minimum_free_bytes':initial,'samples':0,'passed':False}
def save():
    metrics.write_text(json.dumps(report,indent=2))
save()
if initial<reserve:
    report['error']='Insufficient disk for existing conservative UHD reserve'
    save()
    raise SystemExit(report['error'])
start=time.monotonic()
p=subprocess.Popen(sys.argv[3:],start_new_session=True)
try:
    while True:
        report['peak_sampled_process_group_rss_bytes']=max(report['peak_sampled_process_group_rss_bytes'],rss_group(p.pid))
        report['peak_sampled_work_allocated_bytes']=max(report['peak_sampled_work_allocated_bytes'],work_bytes())
        report['minimum_free_bytes']=min(report['minimum_free_bytes'],free())
        report['samples']+=1
        report['elapsed_seconds']=round(time.monotonic()-start,2)
        code=p.poll()
        if code is not None:
            report['returncode']=code
            report['passed']=code==0
            break
        save()
        time.sleep(2)
finally:
    if p.poll() is None:
        try: os.killpg(p.pid,signal.SIGTERM)
        except ProcessLookupError: pass
        try: p.wait(timeout=15)
        except subprocess.TimeoutExpired:
            os.killpg(p.pid,signal.SIGKILL);p.wait()
    report['final_free_bytes']=free()
    report['leftover_work_directories']=[str(x) for x in parent.glob('.nexus-long-*')]
    save()
if not report['passed']: raise SystemExit(report.get('returncode',1) or 1)
if report['leftover_work_directories']: raise SystemExit('Temporary directories remain')
