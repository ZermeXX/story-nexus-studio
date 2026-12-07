import json,re,subprocess
from pathlib import Path
from collections import Counter
commit='723b8c1a2710085e3704c933de0891ee82ab03a7'
def git(*args):return subprocess.check_output(['git',*args],text=True)
paths=[p for p in git('ls-tree','-r','--name-only',commit).splitlines() if (p.startswith('src/') and Path(p).suffix in ('.ts','.tsx','.js','.jsx')) or p in ('server.ts','index.html')]
pattern=re.compile(r'\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|GoogleGenAI|Worker|importScripts|postMessage|eval|Function)\b|https?://|\b(src|href|action)\s*=')
rows=[]
for path in paths:
 for n,line in enumerate(git('show',commit+':'+path).splitlines(),1):
  for m in pattern.finditer(line):
   kind=m.group(1) or 'url-or-resource'
   risk,protection,fix='unknown','unverified','manual data-flow review'
   if 'www.w3.org/' in line:
    risk,protection,fix='none','namespace literal','none'
   elif path=='server.ts':
    risk,protection,fix='high','legacy handlers removed in baff6e8','verify no alternate server entry'
   elif 'fontInLogoUrl' in line:
    risk,protection,fix='medium','metadata only; navigation not covered by CSP','review link consumers'
   elif '/api/' in line and 'http' not in line:
    risk,protection,fix='medium','server default deny except catalog and mock','route through verified gateway'
   elif 'https://' in line or kind in ('fetch','XMLHttpRequest','GoogleGenAI'):
    risk,protection,fix='high','browser CSP and fetch/XHR guard where applicable','verify actual destination and remove legacy transport'
   rows.append(dict(file=path,line=n,column=m.start()+1,kind=kind,risk=risk,protection=protection,required_fix=fix,review_method='automated lexical triage',manual_verified=False))
assert len(rows)==244, len(rows)
out=Path('reports/v1.1/classified-244.json')
out.parent.mkdir(parents=True,exist_ok=True)
out.write_text(json.dumps(dict(sourceCommit=commit,artifact=16062645744,count=len(rows),complete_manual_review=False,counts=dict(Counter(r['risk'] for r in rows)),rows=rows),indent=2))
print('Historical classified rows:',len(rows))
