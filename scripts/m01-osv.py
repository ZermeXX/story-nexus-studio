import json,re,urllib.request,urllib.parse,time,uuid
from pathlib import Path
from collections import Counter
src=json.loads(Path('docs/v1.1/m01-supply-chain-audit.json').read_text())
out=Path('reports/m01');out.mkdir(parents=True,exist_ok=True)
items={}; skipped=[]
def add(name,version,license,origin):
    if not name or not re.fullmatch(r'[0-9]+\.[0-9]+\.[0-9]+(?:[-+][0-9A-Za-z.+-]+)?',version or ''):
        skipped.append(dict(name=name,version=version,origin=origin));return
    key=(name,version)
    item=items.setdefault(key,dict(name=name,version=version,licenses=[],origins=[]))
    if license and license not in item['licenses']:item['licenses'].append(license)
    item['origins'].append(origin)
for x in src['autoclip']['frontendInventory']:
    add(x['path'].rsplit('node_modules/',1)[-1],x['version'],x['license'],'autoclip:'+x['path'])
for x in src['hyperframes']['lockInventory']:
    r=x['resolution'] or ''
    name,sep,version=r.rpartition('@')
    add(name,version,None,'hyperframes:'+x['key'])
components=[]
for (name,version),x in sorted(items.items()):
    purl='pkg:npm/'+urllib.parse.quote(name,safe='/')+'@'+urllib.parse.quote(version,safe='')
    c=dict(type='library',name=name,version=version,purl=purl,**{'bom-ref':purl})
    if x['licenses']:c['licenses']=[{'license':{'name':l}} for l in x['licenses']]
    components.append(c)
def save(name,data): (out/name).write_text(json.dumps(data,indent=2)+'\n')
save('sbom.cdx.json',dict(bomFormat='CycloneDX',specVersion='1.5',serialNumber='urn:uuid:'+str(uuid.uuid4()),version=1,components=components))
save('licenses.json',dict(scope='npm inventory only; metadata not legal verification',entries=list(items.values()),skipped=skipped,unknown=sum(not x['licenses'] for x in items.values())))
keys=sorted(items); results=[]; errors=[]
for i in range(0,len(keys),100):
    batch=keys[i:i+100]
    body=json.dumps({'queries':[{'package':{'ecosystem':'npm','name':n},'version':v} for n,v in batch]}).encode()
    for attempt in range(3):
        try:
            req=urllib.request.Request('https://api.osv.dev/v1/querybatch',data=body,headers={'Content-Type':'application/json'})
            with urllib.request.urlopen(req,timeout=60) as response: data=json.load(response)
            rows=data['results']
            if len(rows)!=len(batch):raise ValueError('response count mismatch')
            results.extend(dict(name=n,version=v,vulnerabilities=row.get('vulns',[])) for (n,v),row in zip(batch,rows))
            break
        except Exception as e:
            if attempt==2:errors.append(dict(offset=i,count=len(batch),error=str(e)))
            else:time.sleep(2**attempt)
save('osv-results.json',dict(scope='npm exact versions from M01 only',queried=len(results),eligible=len(keys),skipped=skipped,errors=errors,complete=not errors and len(results)==len(keys),results=results,activationAllowed=False))
print('OSV checked',len(results),'of',len(keys),'errors',len(errors))
if errors:raise SystemExit(1)
