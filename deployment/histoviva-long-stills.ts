import {readFileSync,writeFileSync,statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {join,dirname} from 'node:path';
import {checkPreparedStillBindings,projectPreparedStills,type PreparedStill} from '../src/utils/histovivaPreparedStills';
import type {AssetMetadata} from '../src/components/art/assetMetadata';
export function verifyUhdPng(data:Buffer,id:string){
 if(data.length<24||!data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||data.toString('ascii',12,16)!=='IHDR'||data.readUInt32BE(16)<3840||data.readUInt32BE(20)<2160||data.readUInt32BE(16)>8192||data.readUInt32BE(20)>8192||data.readUInt32BE(16)*data.readUInt32BE(20)>24000000)throw Error('UHD source dimensions required');
 const decoded=spawnSync('ffmpeg',['-v','error','-xerror','-err_detect','crccheck+explode','-f','image2pipe','-c:v','png','-i','pipe:0','-frames:v','1','-f','framemd5','pipe:1'],{input:data,timeout:30000,maxBuffer:65536});
 if(decoded.status!==0||!/^0,\s/m.test(decoded.stdout?.toString()??'')||!data.subarray(-12).equals(Buffer.from('0000000049454e44ae426082','hex')))throw Error('UHD PNG decode failed: '+id);
}
export function verifyPreparedStillFiles(raw:unknown,catalog:readonly {id:string;metadata?:AssetMetadata}[],ranges:readonly {asset_id:string;image_sha256:string;provenance_revision?:number}[],requestPath:string,assets?:string){
 const rows=projectPreparedStills(raw);
 checkPreparedStillBindings(rows,catalog,ranges);
 const names=new Map<string,string>();
 for(const [i,m] of rows.entries()){
  const name='prepared-'+i+'.png',path=join(dirname(requestPath),name),st=statSync(path);
  if(!st.isFile()||st.size!==m.bytes)throw Error('UHD still size mismatch');
  const data=readFileSync(path);
  if(data.length!==m.bytes||createHash('sha256').update(data).digest('hex')!==m.sha256)throw Error('UHD still SHA-256 mismatch');
  verifyUhdPng(data,m.asset_id);if(assets)writeFileSync(join(assets,name),data,{flag:'wx'});
  names.set(m.asset_id,name);
 }
 return names;
}
