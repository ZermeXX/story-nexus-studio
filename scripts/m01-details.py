import json,hashlib,urllib.request,urllib.parse,time
from pathlib import Path
p=Path('docs/v1.1/m01-results')
expected={'licenses.json':'c369365edd8d966dee44891f5b148a901dd08e9d58eef95c7d44e36df55d6111','osv-results.json':'ade2226c621dbe66250d607fd74707fab6d6160961d7c648660ff0fd2c375719','sbom.cdx.json':'c7ac0accff0375c3ead7acff8e191710fcaa11f7b945a2a00b6d10cb117ca222'}
for n,h in expected.items():assert hashlib.sha256((p/n).read_bytes()).hexdigest()==h,n
a=json.loads((p/'osv-results.json').read_text()); l=json.loads((p/'licenses.json').read_text())
orig={(x['name'],x['version']):x['origins'] for x in l['entries']}
ids={}
for x in a['results']:
 for v in x['vulnerabilities']:
  ids.setdefault(v['id'],[]).append(dict(name=x['name'],version=x['version'],origins=orig.get((x['name'],x['version']),[])))
assert len(ids)==82,len(ids)
rows=[];errors=[]
for id,packages in sorted(ids.items()):
 for attempt in range(3):
  try:
   with urllib.request.urlopen('https://api.osv.dev/v1/vulns/'+urllib.parse.quote(id,safe=''),timeout=30) as f:d=json.load(f)
   assert d['id']==id
   rows.append(dict(id=id,cve=[x for x in d.get('aliases',[]) if x.startswith('CVE-')],severity=d.get('severity',[]),affected=d.get('affected',[]),packages=packages,raw=d))
   break
  except Exception as e:
   if attempt==2:errors.append(dict(id=id,error=str(e)))
   else:time.sleep(2**attempt)
out=Path('reports/m01-detail');out.mkdir(parents=True,exist_ok=True)
(out/'ghsa-details.json').write_text(json.dumps(dict(expected=82,received=len(rows),errors=errors,hashes=expected,rows=rows,activationAllowed=False),indent=2))
if errors:raise SystemExit(1)
