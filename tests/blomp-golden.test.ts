import {test,expect} from 'bun:test';
import {readFileSync} from 'node:fs';
import {BLOMP_DIAGNOSTIC as D,makeBlompRequest,interpret,capacitySatisfies,type BlompMode} from '../src/lib/blompDiagnosticContract';
const f=JSON.parse(readFileSync(new URL('./fixtures/blomp-golden-v1.json',import.meta.url),'utf8'));
for(const c of f.cases){
 test('golden '+c.name,()=>{
  const e=c.envelope;
  const mode=c.mode as BlompMode;
  const req=makeBlompRequest(f.request_id,mode,1000,true);
  const base={id:f.run_id,repository:D.repository,workflowId:D.workflowId,branch:D.branch,head:D.head,event:'workflow_dispatch',createdAt:2000};
  // Test-only projection, not an authoritative receipt or a transport adapter.
  const identityOK=e.version===1&&e.synthetic===true&&e.request_id===f.request_id&&e.mode===mode&&e.repository===D.repository&&e.workflow_id===D.workflowId&&e.workflow_path==='.github/workflows/'+D.workflow&&e.branch===D.branch&&e.head_sha===f.head_sha&&e.head_sha===D.head&&e.run_id===f.run_id&&e.run_attempt===1;
  const exactKeys=(x:unknown,keys:string[])=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join('|')===keys.sort().join('|');
  const strictEnvelope=identityOK&&exactKeys(e,['version','synthetic','request_id','mode','repository','workflow_id','workflow_path','branch','head_sha','run_id','run_attempt','report']);
  const strictReport=mode==='read_only'?exactKeys(e.report,['mode','backend','container_listing','prefix_listing','write_verified','object_read_verified','capacity'])&&e.report.backend==='s3'&&e.report.container_listing==='LIST_OK':exactKeys(e.report,['provider','connection','required_bytes','free_bytes','capacity']);
  const result=interpret(req,{...base,requestId:req.requestId,mode},{...base,status:'completed',conclusion:'success',attempt:1},identityOK?{runId:e.run_id,attempt:e.run_attempt,requestId:e.request_id,mode:e.mode,report:e.report}:null);
  expect(result.state).toBe(c.tsReportState);
  expect(strictEnvelope&&strictReport&&(result.state==='listing_verified'||result.state==='probe_verified')).toBe(c.python);
  expect(capacitySatisfies(result,f.required_bytes)).toBe(c.capacity);
  // Every input in this corpus is test data, never live evidence.
  expect(f.synthetic).toBe(true);
 });
}
