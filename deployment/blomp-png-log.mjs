import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const files=[];
for(const width of [1600,390]){
 const b=await readFile('/tmp/blomp-ui-screens/mock-'+width+'.png');
 if(b.length>350000||b.length<33||b.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||b.readUInt32BE(16)!==width)throw Error('PNG_LIMIT_OR_FORMAT');
 const encoded=b.toString('base64');
 const chunks=encoded.match(/.{1,2048}/g);
 files.push({width,b,chunks,height:b.readUInt32BE(20)});
}
for(const {width,b,chunks,height} of files){
 console.log('BLOMP_PNG_META '+JSON.stringify({width,height,bytes:b.length,sha256:createHash('sha256').update(b).digest('hex'),chunks:chunks.length}));
 chunks.forEach((chunk,i)=>console.log('BLOMP_PNG_PART '+width+' '+i+' '+chunk));
}
