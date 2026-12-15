// Test-only instrumentation in disposable CI checkout. Never commit transformed component.
import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const variant=process.argv[2];assert(['A','B'].includes(variant));
const path='src/design-system/HistovivaAnchorDraft.tsx';
let src=await readFile(path,'utf8');
function replaceOnce(needle,replacement){assert.equal(src.split(needle).length,2,'Unexpected diagnostic marker: '+needle);src=src.replace(needle,()=>replacement)}
const expression="words.map(w=><option key={w.id} value={w.id}>{w.text} · №{w.occurrence} · [{w.start}, {w.end})</option>)";
replaceOnce("{words.map(w=><option key={w.id} value={w.id}>{w.text} · №{w.occurrence} · [{w.start}, {w.end})</option>)}",'{diagnosticOptions}');
replaceOnce(" const field='w-full min-w-0 rounded border border-studio-border bg-studio-bg p-2';",` performance.mark('anchor-ab-render');
 const makeDiagnosticOptions=()=>{const start=performance.now();const result=${expression};performance.measure('anchor-ab-options',{start,end:performance.now()});return result};
 const diagnosticOptions=${variant==='A'?'makeDiagnosticOptions()':'useMemo(makeDiagnosticOptions,[words])'};
 const field='w-full min-w-0 rounded border border-studio-border bg-studio-bg p-2';`);
replaceOnce('if(await guard()&&mounted.current&&!latestDisabled.current)change()', 'if(await diagnosticGuard(guard)&&mounted.current&&!latestDisabled.current)change()');
replaceOnce('export function HistovivaAnchorDraft(', `async function diagnosticGuard(guard:()=>Promise<boolean>){const start=performance.now();try{return await guard()}finally{performance.measure('anchor-ab-guard',{start,end:performance.now()})}}
export function HistovivaAnchorDraft(`);
await writeFile(path,src);
console.log('Diagnostic source variant '+variant+' prepared; no guard semantics changed');
