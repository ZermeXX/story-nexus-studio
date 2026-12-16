import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {bindLongDraftInputs,buildLongDraftReport,assertLongDraftReport} from '../deployment/histoviva-long-package';

const hash=(x:string)=>createHash('sha256').update(x).digest('hex');
const seal=(format:string,content:object)=>({format,version:1,content,sha256:hash(JSON.stringify(content))});
const project={workspaceId:'histoviva',projectId:'synthetic-unit',revision:7,archived:false};
const plan={frames:180,project_id:project.projectId,revision:project.revision,wav_sha256:'b'.repeat(64),physical_mp4_verified:false,production_ready:false};
const raw=seal('story-nexus-project',{project,payload:{script:'test'}}),request={project_id:plan.project_id,revision:plan.revision,wav_sha256:plan.wav_sha256,boundaries:[]};
const art=seal('nexus-art-catalog',{project,assets:[]});
const identity={sha256:'a'.repeat(64),bytes:32_000_000};
const receipt=(pass:boolean)=>JSON.stringify({schema:'histoviva-hcqs-technical-media-v1',status:pass?'technical_profile_pass':'technical_profile_blocked',technical_profile_pass:pass,production_ready:false,blocked_checks:pass?[]:['bitrate_in_range'],checks:{mp4_container:true,uhd_dimensions_sar:true,h264:true,rec709_tags:true,declared_30fps:true,aac_48k_stereo:true,timeline_duration:true,video_pts_cfr:true,audio_pts_contiguous:true,bitrate_in_range:pass,full_decode:true},expected_frames:180,decoded_frames:180,duration_seconds:6,file_bytes:identity.bytes,sha256:identity.sha256,video_dimensions:[3840,2160],video_codec:'h264',audio_codec:'aac',video_bitrate_target_bps:[35_000_000,45_000_000],packet_measurements:{video_packets:180,audio_packets:283,video_payload_bytes:pass?30_000_000:30_000,measured_video_bitrate_bps:pass?40_000_000:40_000,video_pts_cfr:true,audio_pts_contiguous:true,bitrate_in_range:pass},not_verified:['full HCQS-1.0 release readiness']});
const inputs=bindLongDraftInputs(plan,raw,request,art),probe='{"streams":[]}';
const build=(pass:boolean)=>buildLongDraftReport(plan,inputs,identity,receipt(pass),probe,pass?0:2,'renderer-pin-test');
test('reopen report supports technical PASS without release permission',()=>{
 const r=build(true);assert.equal(r.production_ready,false);assert.equal(r.technical_qc.production_ready,false);assert.equal(r.technical_qc.technical_profile_pass,true);assert.equal(r.input_binding.master_sha256,plan.wav_sha256);assert.equal(r.ffprobe_sha256,hash(probe));assertLongDraftReport(JSON.parse(JSON.stringify(r)),r);
});
test('valid blocked draft report retains bitrate blocker and source identities',()=>{
 const r=build(false);assert.deepEqual(r.technical_qc.blocked_checks,['bitrate_in_range']);assert.equal(r.technical_qc.report_sha256,hash(receipt(false)));assert.equal(r.input_binding.project_sha256,raw.sha256);assert.equal(r.art_catalog_sha256,art.sha256);assertLongDraftReport(JSON.parse(JSON.stringify(r)),r);
});
test('stored report is rejected for legacy, altered probe, release, and source binding',()=>{
 const r=build(false);for(const changed of [{...r,input_binding:undefined},{...r,ffprobe_sha256:'c'.repeat(64)},{...r,production_ready:true},{...r,input_binding:{...r.input_binding,project_sha256:'d'.repeat(64)}}])assert.throws(()=>assertLongDraftReport(changed,r),/Stored draft report/);
});
test('same-revision changes produce different bindings and invalid input digests reject',()=>{
 const changed=seal('story-nexus-project',{project,payload:{script:'changed'}});assert.notEqual(bindLongDraftInputs(plan,changed,request,art).project_sha256,inputs.project_sha256);assert.notEqual(bindLongDraftInputs(plan,raw,{...request,boundaries:[1]},art).boundary_request_sha256,inputs.boundary_request_sha256);assert.throws(()=>bindLongDraftInputs(plan,{...raw,sha256:'0'.repeat(64)},request,art));assert.throws(()=>bindLongDraftInputs(plan,raw,request,{...art,sha256:'0'.repeat(64)}));
});
