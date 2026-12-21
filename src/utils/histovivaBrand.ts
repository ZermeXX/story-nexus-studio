// Histoviva Brand Kit v2; asset identity, not an online asset registry.
export const BRAND_ASSETS={
 primary:{name:'Histoviva_Logo_01_Dark_Gold_Transparent.png',sha256:'355089bb879bb9897a6c7ba020831a4a30859457cfac57da5f80018e2f1d3234',bytes:1235468},
 reserve:{name:'Histoviva_Logo_02_Blue_Gold_Transparent.png',sha256:'cb1de814985e26577c3685e111b09b7b6091c0b2b9580f2b5e1c8c5ef723f7c7',bytes:1697206},
 intro:{name:'Histoviva_Echoes_of_Time_4K.mp4',sha256:'fdafec63b1b1c6ffe2b01cc85627d3a18dad3bf9299b640eb31998b9ad6c40eb',bytes:7847353},
 subscribe:{name:'Histoviva_Golden_Subscribe_4K.mov',sha256:'fa8b49d5394f04ce03bb9536b53c706bc294cc14b78b9439ab011eb8d65029e8',bytes:14867881},
 badgeFont:{name:'Raleway_700Bold.ttf',sha256:'dc26a12a68cb78a83d13dcea38848af687b6d0260fa2df7ace13381508516ae1',bytes:163768},
 outro:{name:'Histoviva_End_Screen_4K.mp4',sha256:'1d086125d2fa0e73e05b58ac0cd16b3b83b079830ed6a95e8578f15a334477ce',bytes:97009702},
} as const;
export const BRAND_OUTRO_FRAMES=600;
export type BadgeStyle={font:'Raleway';weight:700;text:string;fill:string;accent:string;background:string;textOpacity:number;opacity:number;accentOpacity:number;backgroundOpacity:number;duration:number;fontScale?:number};
export type BrandSettings={version:2;logo:boolean;logoVariant:'primary'|'reserve';outro:boolean;badges:boolean;intro:boolean;subscribe:boolean;introAfterFrame?:number;subscribeAtFrame?:number;badgeVersion?:8;badgeStyle:BadgeStyle};
export const defaultBrand=():BrandSettings=>({version:2,logo:false,logoVariant:'primary',outro:false,badges:false,intro:false,subscribe:false,badgeStyle:{font:'Raleway',weight:700,text:'#FFFFFF',fill:'#5B171C',accent:'#DEB767',background:'#07090C',textOpacity:1,opacity:.92,accentOpacity:1,backgroundOpacity:.75,duration:4}});
export function projectBrand(raw:unknown):BrandSettings|undefined{
 if(raw===undefined)return;
 const a=raw as BrandSettings,s=a?.badgeStyle;
 const color=(v:unknown)=>typeof v==='string'&&/^#[0-9a-fA-F]{6}$/.test(v);
 const unit=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1;
 if(!a||Object.keys(a).some(k=>!['version','logo','logoVariant','outro','badges','intro','subscribe','badgeStyle','introAfterFrame','subscribeAtFrame','badgeVersion'].includes(k))||a.version!==2||typeof a.logo!=='boolean'||!['primary','reserve'].includes(a.logoVariant)||typeof a.outro!=='boolean'||typeof a.badges!=='boolean'||typeof a.intro!=='boolean'||typeof a.subscribe!=='boolean'||(a.badges&&a.badgeVersion!==8)||(a.badgeVersion!==undefined&&a.badgeVersion!==8)||(a.intro&&(!Number.isSafeInteger(a.introAfterFrame)||a.introAfterFrame!<=0))||(a.subscribe&&!Number.isSafeInteger(a.subscribeAtFrame))||[a.introAfterFrame,a.subscribeAtFrame].some(v=>v!==undefined&&(!Number.isSafeInteger(v)||v<0))||
 !s||Object.keys(s).some(k=>!['font','weight','text','fill','accent','background','textOpacity','opacity','accentOpacity','backgroundOpacity','duration','fontScale'].includes(k))||(s.fontScale!==undefined&&(!Number.isFinite(s.fontScale)||s.fontScale<0.7||s.fontScale>1.1))||s.font!=='Raleway'||s.weight!==700||![s.text,s.fill,s.accent,s.background].every(color)||!unit(s.textOpacity)||!unit(s.accentOpacity)||!unit(s.opacity)||!unit(s.backgroundOpacity)||!Number.isFinite(s.duration)||s.duration<3||s.duration>6)throw Error('Invalid Histoviva Brand Kit settings or placement');
 return {version:2,logo:a.logo,logoVariant:a.logoVariant,outro:a.outro,badges:a.badges,intro:a.intro,subscribe:a.subscribe,...(a.badgeVersion===8?{badgeVersion:8 as const}:{}),...(a.introAfterFrame!==undefined?{introAfterFrame:a.introAfterFrame}:{}),...(a.subscribeAtFrame!==undefined?{subscribeAtFrame:a.subscribeAtFrame}:{}),badgeStyle:{...s}};
}
export function brandFrames(narrationFrames:number,brand?:BrandSettings){
 if(!Number.isSafeInteger(narrationFrames)||narrationFrames<=0)throw Error('Invalid brand frame count');
 if(brand?.intro&&(!brand.introAfterFrame||brand.introAfterFrame>=narrationFrames))throw Error('Intro must follow the hook, within narration');
 if(brand?.subscribe&&(brand.subscribeAtFrame===undefined||brand.subscribeAtFrame+150>narrationFrames))throw Error('Subscribe must fit within narration');
 if(brand?.intro&&brand.subscribe&&brand.subscribeAtFrame!<brand.introAfterFrame!&&brand.subscribeAtFrame!+150>brand.introAfterFrame!)throw Error('Subscribe crosses intro');
 const total=narrationFrames+(brand?.intro?180:0)+(brand?.outro?BRAND_OUTRO_FRAMES:0);
 if(total>36000)throw Error('С заставкой общий фильм не должен превышать 20 минут.');
 return total;
}
export function brandKeys(brand:BrandSettings){return [...(brand.logo?[brand.logoVariant]:[]),...(brand.outro?['outro' as const]:[]),...(brand.intro?['intro' as const]:[]),...(brand.subscribe?['subscribe' as const]:[]),...(brand.badges?['badgeFont' as const,...(!brand.logo||brand.logoVariant!=='primary'?['primary' as const]:[])]:[])]}

export const v8Style=():BadgeStyle=>({...defaultBrand().badgeStyle,fill:'#AF2D19',accent:'#CAA65C',background:'#0A0E12',opacity:1,backgroundOpacity:214/255,duration:5});
// An untouched pre-V8 profile may be upgraded in the editor; custom saved values never change.
export function editorBrand(saved?:BrandSettings):BrandSettings{
 const b=saved??defaultBrand();
 if(b.badgeVersion===8)return b;
 const legacy=defaultBrand().badgeStyle;
 const untouched=Object.keys(b.badgeStyle).length===Object.keys(legacy).length&&Object.entries(legacy).every(([k,v])=>b.badgeStyle[k as keyof BadgeStyle]===v);
 return {...b,badgeVersion:8,badgeStyle:untouched?v8Style():{...b.badgeStyle}};
}
export const badgeFontPixels=(style:BadgeStyle)=>({title:Math.round(155*(style.fontScale??1)),subtitle:Math.round(96*(style.fontScale??1))});
export type BadgeEvent={start:number;end:number;text:string};
export function brandBadgeEvents(brand:BrandSettings|undefined,scenes:{text_overlay?:string;shots?:{shot_id:string}[]}[],ranges:{shot_id:string;start_frame:number;end_frame:number}[]):BadgeEvent[]{
 if(!brand?.badges)return [];
 const events:BadgeEvent[]=[];
 for(const s of scenes){const text=s.text_overlay?.trim();if(!text)continue;
  const first=ranges.find(r=>r.shot_id===s.shots?.[0]?.shot_id),last=ranges.find(r=>r.shot_id===s.shots?.at(-1)?.shot_id);
  if(!first||!last||text.length>350)throw Error('Invalid V8 label');
  const start=first.start_frame+15,end=start+Math.round(brand.badgeStyle.duration*30);
  if(end>last.end_frame)throw Error('V8 label must fit its scene');
  if(brand.intro&&start<brand.introAfterFrame!&&end>brand.introAfterFrame!)throw Error('V8 label crosses intro');
  if(brand.subscribe&&start<brand.subscribeAtFrame!+150&&end>brand.subscribeAtFrame!)throw Error('V8 label overlaps subscribe');
  events.push({start,end,text});
 }
 if(!events.length)throw Error('No existing scene labels for V8');
 return events;
}
