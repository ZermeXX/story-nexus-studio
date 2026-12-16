/** Binds the accepted local validator receipt to the exact newly rendered draft.
 * A low-bitrate result may remain a physically valid draft, never a release.
 * Any missing, inconsistent, or other failed check aborts the output handoff.
 */
export const HCQS_VALIDATOR_SHA256='3b0ab679595fae0b08d34dbc44fa107525e5300c3b3050c24a0fcf9fba40da0d';
export const HCQS_RECEIPT_FILE='hcqs-technical-qc.json';
const REQUIRED=['mp4_container','uhd_dimensions_sar','h264','rec709_tags','declared_30fps','aac_48k_stereo','timeline_duration','video_pts_cfr','audio_pts_contiguous','bitrate_in_range','full_decode'] as const;
type Binding={frames:number;bytes:number;sha256:string};
const object=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const integer=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>0;
const numberArray=(v:unknown,expected:number[])=>Array.isArray(v)&&v.length===expected.length&&v.every((x,i)=>x===expected[i]);
const reject=(reason:string):never=>{throw Error('HCQS draft handoff blocked: '+reason);};
export function bindHcqsDraftReceipt(exitCode:number|null,receipt:unknown,binding:Binding){
 if(!integer(binding.frames)||binding.frames>36000||!integer(binding.bytes)||!(/^[a-f0-9]{64}$/).test(binding.sha256))return reject('invalid expected media identity');
 if(!object(receipt)||receipt.schema!=='histoviva-hcqs-technical-media-v1'||receipt.production_ready!==false||'error' in receipt)return reject('invalid validator receipt');
 if(receipt.sha256!==binding.sha256||receipt.file_bytes!==binding.bytes||receipt.expected_frames!==binding.frames||receipt.decoded_frames!==binding.frames||receipt.duration_seconds!==binding.frames/30)return reject('receipt media identity, duration or decode count mismatch');
 if(!numberArray(receipt.video_dimensions,[3840,2160])||receipt.video_codec!=='h264'||receipt.audio_codec!=='aac'||!numberArray(receipt.video_bitrate_target_bps,[35000000,45000000]))return reject('profile identity mismatch');
 const checks=receipt.checks;
 if(!object(checks)||Object.keys(checks).length!==REQUIRED.length||REQUIRED.some(k=>typeof checks[k]!=='boolean'))return reject('incomplete or unknown checks');
 for(const key of REQUIRED)if(key!=='bitrate_in_range'&&checks[key]!==true)return reject(key);
 const packets=receipt.packet_measurements;
 if(!object(packets)||packets.video_packets!==binding.frames||!integer(packets.audio_packets)||!integer(packets.video_payload_bytes)||packets.video_payload_bytes>binding.bytes||packets.video_pts_cfr!==true||packets.audio_pts_contiguous!==true)return reject('invalid packet measurements');
 const scaled=packets.video_payload_bytes*8*30;
 const rate=scaled/binding.frames;
 if(!Number.isSafeInteger(scaled)||typeof packets.measured_video_bitrate_bps!=='number'||!Number.isFinite(packets.measured_video_bitrate_bps)||Math.abs(packets.measured_video_bitrate_bps-rate)>0.001)return reject('inconsistent measured video bitrate');
 const pass=scaled>=35000000*binding.frames&&scaled<=45000000*binding.frames;
 const expectedBlocked=pass?[]:['bitrate_in_range'];
 if(checks.bitrate_in_range!==pass||packets.bitrate_in_range!==pass||receipt.technical_profile_pass!==pass||receipt.status!==(pass?'technical_profile_pass':'technical_profile_blocked')||exitCode!==(pass?0:2)||!Array.isArray(receipt.blocked_checks)||receipt.blocked_checks.length!==expectedBlocked.length||receipt.blocked_checks.some((v,i)=>v!==expectedBlocked[i]))return reject('inconsistent validator disposition');
 if(!Array.isArray(receipt.not_verified)||!receipt.not_verified.includes('full HCQS-1.0 release readiness'))return reject('missing release limitation');
 return {status:pass?'technical_profile_pass':'technical_profile_blocked',technical_profile_pass:pass,blocked_checks:expectedBlocked,production_ready:false as const};
}
