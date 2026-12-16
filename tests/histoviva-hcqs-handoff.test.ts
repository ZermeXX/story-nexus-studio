import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {bindHcqsDraftReceipt} from '../deployment/histoviva-hcqs-handoff';
const identity={frames:180,bytes:32000000,sha256:'a'.repeat(64)};
const fixture=(payload=30000000)=>{const rate=payload*8*30/identity.frames,pass=rate>=35000000&&rate<=45000000;return {
 schema:'histoviva-hcqs-technical-media-v1',status:pass?'technical_profile_pass':'technical_profile_blocked',technical_profile_pass:pass,production_ready:false,
 blocked_checks:pass?[]:['bitrate_in_range'],checks:{mp4_container:true,uhd_dimensions_sar:true,h264:true,rec709_tags:true,declared_30fps:true,aac_48k_stereo:true,timeline_duration:true,video_pts_cfr:true,audio_pts_contiguous:true,bitrate_in_range:pass,full_decode:true},
 expected_frames:identity.frames,decoded_frames:identity.frames,duration_seconds:6,file_bytes:identity.bytes,sha256:identity.sha256,video_dimensions:[3840,2160],video_codec:'h264',audio_codec:'aac',video_bitrate_target_bps:[35000000,45000000],
 packet_measurements:{video_packets:180,audio_packets:283,video_payload_bytes:payload,measured_video_bitrate_bps:rate,video_pts_cfr:true,audio_pts_contiguous:true,bitrate_in_range:pass},not_verified:['full HCQS-1.0 release readiness']
};};
test('valid technical receipt is bound, but never release-ready',()=>assert.deepEqual(bindHcqsDraftReceipt(0,fixture(),identity),{status:'technical_profile_pass',technical_profile_pass:true,blocked_checks:[],production_ready:false}));
test('low bitrate receipt remains a blocked physically verified draft',()=>assert.deepEqual(bindHcqsDraftReceipt(2,fixture(30000),identity),{status:'technical_profile_blocked',technical_profile_pass:false,blocked_checks:['bitrate_in_range'],production_ready:false}));
test('technical bitrate inclusive bounds are checked from real payload arithmetic',()=>{
 for(const payload of [26250000,33750000]){
  const b={...identity,bytes:34000000},r={...fixture(payload),file_bytes:b.bytes};
  assert.equal(bindHcqsDraftReceipt(0,r,b).technical_profile_pass,true);
 }
});
test('above-target measured bitrate can only be a blocked draft',()=>{
 const b={...identity,bytes:40000000},r={...fixture(36000000),file_bytes:b.bytes};
 assert.deepEqual(bindHcqsDraftReceipt(2,r,b).blocked_checks,['bitrate_in_range']);
});
const corruptions:[string,(x:ReturnType<typeof fixture>)=>void][]=[
 ['wrong hash',x=>{x.sha256='b'.repeat(64);}],
 ['wrong bytes',x=>{x.file_bytes++;}],
 ['wrong expected frames',x=>{x.expected_frames--; }],
 ['wrong decoded frames',x=>{x.decoded_frames--; }],
 ['wrong duration',x=>{x.duration_seconds=5;}],
 ['fake release readiness',x=>{x.production_ready=true;}],
 ['wrong color',x=>{x.checks.rec709_tags=false;}],
 ['failed decode',x=>{x.checks.full_decode=false;}],
 ['noncontiguous audio',x=>{x.packet_measurements.audio_pts_contiguous=false;}],
 ['missing check',x=>{delete (x.checks as Partial<typeof x.checks>).h264;}],
 ['wrong packet count',x=>{x.packet_measurements.video_packets--;}],
 ['payload exceeds media bytes',x=>{x.packet_measurements.video_payload_bytes=identity.bytes+1;}],
 ['invented bitrate',x=>{x.packet_measurements.measured_video_bitrate_bps=40000001;}],
 ['wrong status',x=>{x.status='technical_profile_blocked';}],
 ['wrong blocker',x=>{x.blocked_checks=['rec709_tags'];}],
 ['release limitation missing',x=>{x.not_verified=[];}],
 ['altered threshold',x=>{x.video_bitrate_target_bps=[1,2];}],
 ['contradictory bitrate flag',x=>{x.packet_measurements.bitrate_in_range=false;}],
];
for(const [name,mutate] of corruptions)test('rejects '+name,()=>{const r=fixture();mutate(r);assert.throws(()=>bindHcqsDraftReceipt(0,r,identity),/HCQS draft handoff blocked/);});
test('rejects error or missing receipt and inconsistent exit codes',()=>{
 for(const r of [null,{}, {schema:'histoviva-hcqs-technical-media-v1',error:'bad'}])assert.throws(()=>bindHcqsDraftReceipt(2,r,identity));
 for(const code of [null,1,2,3])assert.throws(()=>bindHcqsDraftReceipt(code,fixture(),identity));
 assert.throws(()=>bindHcqsDraftReceipt(0,fixture(30000),identity));
});
