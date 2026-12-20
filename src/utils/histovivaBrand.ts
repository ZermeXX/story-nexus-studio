// Histoviva Brand Kit v2; asset identity, not an online asset registry.
export const BRAND_ASSETS={
 primary:{name:'Histoviva_Logo_01_Dark_Gold_Transparent.png',sha256:'355089bb879bb9897a6c7ba020831a4a30859457cfac57da5f80018e2f1d3234',bytes:1235468},
 reserve:{name:'Histoviva_Logo_02_Blue_Gold_Transparent.png',sha256:'cb1de814985e26577c3685e111b09b7b6091c0b2b9580f2b5e1c8c5ef723f7c7',bytes:1697206},
 outro:{name:'Histoviva_End_Screen_4K.mp4',sha256:'1d086125d2fa0e73e05b58ac0cd16b3b83b079830ed6a95e8578f15a334477ce',bytes:97009702},
} as const;
export const BRAND_OUTRO_FRAMES=600;
export type BadgeStyle={font:'Raleway';weight:700;text:string;fill:string;accent:string;background:string;textOpacity:number;opacity:number;accentOpacity:number;backgroundOpacity:number;duration:number};
export type BrandSettings={version:2;logo:boolean;logoVariant:'primary'|'reserve';outro:boolean;badges:false;intro:false;subscribe:false;badgeStyle:BadgeStyle};
export const defaultBrand=():BrandSettings=>({version:2,logo:false,logoVariant:'primary',outro:false,badges:false,intro:false,subscribe:false,badgeStyle:{font:'Raleway',weight:700,text:'#FFFFFF',fill:'#5B171C',accent:'#DEB767',background:'#07090C',textOpacity:1,opacity:.92,accentOpacity:1,backgroundOpacity:.75,duration:4}});
export function projectBrand(raw:unknown):BrandSettings|undefined{
 if(raw===undefined)return;
 const a=raw as BrandSettings,s=a?.badgeStyle;
 const color=(v:unknown)=>typeof v==='string'&&/^#[0-9a-fA-F]{6}$/.test(v);
 const unit=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1;
 if(!a||Object.keys(a).length!==8||a.version!==2||typeof a.logo!=='boolean'||!['primary','reserve'].includes(a.logoVariant)||typeof a.outro!=='boolean'||a.badges!==false||a.intro!==false||a.subscribe!==false||
 !s||Object.keys(s).length!==11||s.font!=='Raleway'||s.weight!==700||![s.text,s.fill,s.accent,s.background].every(color)||!unit(s.textOpacity)||!unit(s.accentOpacity)||!unit(s.opacity)||!unit(s.backgroundOpacity)||!Number.isFinite(s.duration)||s.duration<3||s.duration>6)throw Error('Invalid Histoviva Brand Kit settings; original missing elements must remain disabled');
 return {version:2,logo:a.logo,logoVariant:a.logoVariant,outro:a.outro,badges:false,intro:false,subscribe:false,badgeStyle:{...s}};
}
export function brandFrames(narrationFrames:number,brand?:BrandSettings){
 if(!Number.isSafeInteger(narrationFrames)||narrationFrames<=0)throw Error('Invalid brand frame count');
 const total=narrationFrames+(brand?.outro?BRAND_OUTRO_FRAMES:0);
 if(total>36000)throw Error('С заставкой общий фильм не должен превышать 20 минут.');
 return total;
}
export function brandKeys(brand:BrandSettings){return [...(brand.logo?[brand.logoVariant]:[]),...(brand.outro?['outro' as const]:[])]}
