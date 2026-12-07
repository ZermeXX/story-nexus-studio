import json,re
from pathlib import Path
root=Path.cwd()
paths=sorted(p for p in Path('src').rglob('*') if p.suffix in ('.ts','.tsx','.js','.jsx'))
paths += [p for p in (Path('server.ts'),Path('index.html')) if p.exists()]
known=set(paths)
modules={}
pattern=re.compile(r'\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|GoogleGenAI|Worker|importScripts|postMessage|eval|Function)\b|https?://|\b(src|href|action)\s*=')
imports=re.compile(r'''(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\brequire\s*\(\s*)['"]([^'"]+)['"]''')
for p in paths:
    source=p.read_text(encoding='utf-8')
    edges=[]
    for spec in imports.findall(source):
        resolved=None
        if spec.startswith(('.', '@/')):
            b=(p.parent/spec if spec.startswith('.') else Path('src')/spec[2:]).resolve()
            for candidate in [b]+[Path(str(b)+s) for s in ('.ts','.tsx','.js','.jsx')]+[b/('index'+s) for s in ('.ts','.tsx','.js','.jsx')]:
                if candidate.is_file() and candidate.is_relative_to(root) and candidate.relative_to(root) in known:
                    resolved=str(candidate.relative_to(root));break
        edges.append(dict(specifier=spec,resolved=resolved))
    modules[str(p)]=dict(imports=edges,findings=[dict(line=i,kind=m.group(1) or 'url-or-resource') for i,line in enumerate(source.splitlines(),1) for m in pattern.finditer(line)])
def closure(entry):
    seen=set()
    def visit(p):
        if p in seen or p not in modules:return
        seen.add(p)
        for e in modules[p]['imports']:
            if e['resolved']:visit(e['resolved'])
    visit(entry)
    return sorted(seen)
report=dict(schema=2,complete=False,method='lexical imports and network indicators; unresolved and package internals require review',modules=modules,studios=[dict(name=n,entry='src/App.tsx',reachable=closure('src/App.tsx')) for n in ('Script','Ambient','Cover','Art','Voice','Montage','Growth')])
out=Path('reports/v1.1/dependency-audit.json')
out.parent.mkdir(parents=True,exist_ok=True)
out.write_text(json.dumps(report,indent=2),encoding='utf-8')
print('Scanned',len(modules),'modules')
