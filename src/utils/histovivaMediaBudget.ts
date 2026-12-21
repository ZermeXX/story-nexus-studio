// Local, finite production envelope. 1200 s / 4 s + 124 parent-plan tails.
export const MiB=1048576;
export const MOTION_COUNT=424;
export const MOTION_BYTES=8*1024*MiB;
export const MEDIA_FILE_BYTES=64*MiB;
export const ART_COUNT=256; // up to 124 source/derivative pairs, with room for extras
export const ART_BYTES=2*1024*MiB;
export const ART_FILE_BYTES=32*MiB;
export const STILL_COUNT=30;
export const STILL_BYTES=96*MiB;
export const MAX_INPUT_PARTS=4+MOTION_COUNT+1+STILL_COUNT+ART_COUNT;
