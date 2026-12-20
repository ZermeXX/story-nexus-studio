import type {ProjectStorage} from './projectStorage';
import type {HistovivaMasterBinding} from './histovivaMasterBinding';
const sessions=new WeakMap<ProjectStorage,{id:string;revision:number;wav:File}>();
export function rememberVoice(storage:ProjectStorage,id:string,revision:number,wav:File){
 sessions.set(storage,{id,revision,wav});
}
export function sessionVoice(storage:ProjectStorage,b?:HistovivaMasterBinding){
 const last=sessions.get(storage);
 return b&&last&&last.id===b.project_id&&last.revision===b.revision?last.wav:null;
}
export const voiceSections=new WeakMap<File,string>();
