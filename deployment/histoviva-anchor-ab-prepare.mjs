// Test-only instrumentation in disposable CI checkout. Never commit transformed component.
import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const variant=process.argv[2];assert(['A','B'].includes(variant));
const path='src/design-system/HistovivaAnchorDraft.tsx';
let src=await readFile(path,'utf8');
function replaceOnce(needle,replacement){assert.equal(src.split(needle).length,2,'Unexpected diagnostic marker: '+needle);src=src.replace(needle,()=>replacement)}
if(variant==='B'){
 replaceOnce(" const [manual,setManual]=useState('');", " const [manual,setManual]=useState('');\n const pageSize=100, pageCount=Math.max(1,Math.ceil(words.length/pageSize)), pageIndex=Math.max(0,Math.floor(words.findIndex(w=>w.id===id)/pageSize));\n const visibleWords=useMemo(()=>words.slice(pageIndex*pageSize,(pageIndex+1)*pageSize),[words,pageIndex]);");
 replaceOnce('  <label className="grid gap-1">Слово и точное вхождение', '  <label className="grid gap-1">Страница слов<select aria-label="Draft word page" disabled={disabled||!words.length} value={pageIndex} onChange={e=>{setSelected(words[Number(e.target.value)*pageSize]?.id||\'\');setError(\'\');setManual(\'\')}}>{Array.from({length:pageCount},(_,i)=><option key={i} value={i}>{i*pageSize+1}–{Math.min((i+1)*pageSize,words.length)}</option>)}</select></label>\n  <label className="grid gap-1">Слово и точное вхождение');
}
const expression=(variant==='B'?'visibleWords':'words')+".map(w=><option key={w.id} value={w.id}>{w.text} · №{w.occurrence} · [{w.start}, {w.end})</option>)";
replaceOnce("{words.map(w=><option key={w.id} value={w.id}>{w.text} · №{w.occurrence} · [{w.start}, {w.end})</option>)}",'{diagnosticOptions}');
replaceOnce(" const field='w-full min-w-0 rounded border border-studio-border bg-studio-bg p-2';",` performance.mark('anchor-ab-render');
 const makeDiagnosticOptions=()=>{const start=performance.now();const result=${expression};performance.measure('anchor-ab-options',{start,end:performance.now()});return result};
 const diagnosticOptions=${'makeDiagnosticOptions()'};
 const field='w-full min-w-0 rounded border border-studio-border bg-studio-bg p-2';`);
replaceOnce('if(await guard()&&mounted.current&&!latestDisabled.current)change()', 'if(await diagnosticGuard(guard)&&mounted.current&&!latestDisabled.current)change()');
replaceOnce('export function HistovivaAnchorDraft(', `async function diagnosticGuard(guard:()=>Promise<boolean>){const start=performance.now();try{return await guard()}finally{performance.measure('anchor-ab-guard',{start,end:performance.now()})}}
export function HistovivaAnchorDraft(`);
await writeFile(path,src);
console.log('Diagnostic source variant '+variant+' prepared; no guard semantics changed');
