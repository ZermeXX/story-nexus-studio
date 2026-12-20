import {execFileSync} from 'node:child_process';
import {readFileSync,statSync} from 'node:fs';
import {isAbsolute} from 'node:path';
import {assertRendererBytes,RENDERER_COMMIT} from './histoviva-local-preview-core';

// The accepted renderer may be installed as a checkout or as its exact
// content-addressed script. Never execute an unverified local substitute.
export function loadPinnedRenderer(location:string){
 if(!isAbsolute(location))throw Error('Renderer location must be absolute');
 const st=statSync(location);
 const limit=1024*1024;
 let source:Buffer;
 if(st.isDirectory()){
  source=execFileSync('git',['-C',location,'show',RENDERER_COMMIT+':assemble_scenes.py'],{maxBuffer:limit});
 }else if(st.isFile()&&st.size>0&&st.size<=limit){
  source=readFileSync(location);
 }else throw Error('Invalid pinned renderer location');
 if(source.length>limit)throw Error('Renderer source exceeds limit');
 assertRendererBytes(source);
 return source;
}
