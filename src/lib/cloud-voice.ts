export type CloudProvider='azure'|'google';
export type CloudVoice={id:string;name:string;locale:string;gender:'male'|'female';tier:string};
export type CloudConnection={provider:CloudProvider;credential:string;region:string;project:string};
const langMatch=(locale:string,language:string)=>locale.toLowerCase().split('-')[0]===language;
export function strictCloudVoices(voices:CloudVoice[],language:string,gender:string){
 return voices.filter(v=>langMatch(v.locale,language)&&v.gender===gender);
}
function azureHost(region:string){
 if(!/^[a-z][a-z0-9]{1,40}$/.test(region))throw Error('Укажите регион Azure, например westeurope.');
 return 'https://'+region+'.tts.speech.microsoft.com';
}
function headers(c:CloudConnection):Record<string,string>{
 if(!c.credential.trim())throw Error('Подключите аккаунт.');
 if(c.provider==='azure')return {'Ocp-Apim-Subscription-Key':c.credential.trim()};
 if(!/^[a-z][a-z0-9-]{4,61}[a-z0-9]$/.test(c.project))throw Error('Укажите Google Cloud Project ID.');
 return {Authorization:'Bearer '+c.credential.trim(),'x-goog-user-project':c.project};
}
async function request(url:string,init:RequestInit,signal:AbortSignal){
 const res=await fetch(url,{...init,signal,redirect:'error',credentials:'omit'});
 if(!res.ok)throw Error('API HTTP '+res.status);
 return res;
}
export async function loadCloudVoices(c:CloudConnection,language:string,gender:string,signal:AbortSignal){
 const h=headers(c);
 const url=c.provider==='azure'?azureHost(c.region)+'/cognitiveservices/voices/list':'https://texttospeech.googleapis.com/v1/voices?languageCode='+encodeURIComponent(language);
 const data=await (await request(url,{headers:h},signal)).json();
 const raw=c.provider==='azure'?data:data.voices;
 if(!Array.isArray(raw))throw Error('Некорректный каталог голосов.');
 const voices:CloudVoice[]=raw.flatMap((v:any)=>{
  const gender=String(c.provider==='azure'?v.Gender:v.ssmlGender).toLowerCase();
  if(gender!=='male'&&gender!=='female')return [];
  if(c.provider==='azure'){
   if(v.VoiceType!=='Neural'||typeof v.ShortName!=='string'||typeof v.Locale!=='string')return [];
   return [{id:v.ShortName,name:typeof v.DisplayName==='string'?v.DisplayName:v.ShortName,locale:v.Locale,gender,tier:'Neural'}];
  }
  if(typeof v.name!=='string'||!Array.isArray(v.languageCodes))return [];
  const tier=/-(Standard|Wavenet|Neural2)-/i.exec(v.name)?.[1];
  if(!tier)return [];
  return v.languageCodes.filter((l:unknown):l is string=>typeof l==='string').map((locale:string)=>({id:v.name,name:v.name,locale,gender,tier}));
 });
 return Array.from(new Map(strictCloudVoices(voices,language,gender).map(v=>[v.id+'|'+v.locale,v])).values());
}
const xml=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!));
export async function synthesizeCloud(c:CloudConnection,voice:CloudVoice,text:string,signal:AbortSignal){
 if(!text.trim()||new TextEncoder().encode(text).length>4500)throw Error('Введите текст до 4500 байт UTF-8.');
 const h=headers(c);
 let blob:Blob;
 if(c.provider==='azure'){
  const body='<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="'+xml(voice.locale)+'"><voice name="'+xml(voice.id)+'">'+xml(text)+'</voice></speak>';
  blob=await (await request(azureHost(c.region)+'/cognitiveservices/v1',{method:'POST',headers:{...h,'Content-Type':'application/ssml+xml','X-Microsoft-OutputFormat':'audio-24khz-96kbitrate-mono-mp3'},body},signal)).blob();
 }else{
  const res=await request('https://texttospeech.googleapis.com/v1/text:synthesize',{method:'POST',headers:{...h,'Content-Type':'application/json'},body:JSON.stringify({input:{text},voice:{name:voice.id,languageCode:voice.locale},audioConfig:{audioEncoding:'MP3'}})},signal);
  const data=await res.json();
  if(typeof data.audioContent!=='string')throw Error('API не вернул аудио.');
  blob=new Blob([Uint8Array.from(atob(data.audioContent),c=>c.charCodeAt(0))],{type:'audio/mpeg'});
 }
 const bytes=new Uint8Array(await blob.slice(0,3).arrayBuffer());
 if(!blob.size||!((bytes[0]===73&&bytes[1]===68&&bytes[2]===51)||(bytes[0]===255&&(bytes[1]&224)===224)))throw Error('Некорректный MP3.');
 const audio=new AudioContext();
 try{const duration=(await audio.decodeAudioData(await blob.arrayBuffer())).duration;signal.throwIfAborted();if(!Number.isFinite(duration)||duration<=0)throw Error('Некорректная длительность');return {blob,duration};}finally{await audio.close();}
}
