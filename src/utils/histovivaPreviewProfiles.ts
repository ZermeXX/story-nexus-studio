export const HISTOVIVA_PREVIEW_PROFILES={
 'synthetic-diagnostic':{resolution:'720p',width:1280,height:720,maxSeconds:10,bitrate:6},
 'manual-fullhd-preview':{resolution:'1080p',width:1920,height:1080,maxSeconds:60,bitrate:12},
 'manual-qhd-preview':{resolution:'2k',width:2560,height:1440,maxSeconds:10,bitrate:20},
 'manual-4k-preview':{resolution:'4k',width:3840,height:2160,maxSeconds:10,bitrate:40}
} as const;
export type HistovivaPreviewMode=keyof typeof HISTOVIVA_PREVIEW_PROFILES;
export function histovivaPreviewProfile(mode:unknown){
 if(typeof mode!=='string'||!Object.prototype.hasOwnProperty.call(HISTOVIVA_PREVIEW_PROFILES,mode))throw Error('Invalid preview mode');
 return HISTOVIVA_PREVIEW_PROFILES[mode as HistovivaPreviewMode];
}
