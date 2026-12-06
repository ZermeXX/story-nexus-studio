import type {ProjectPayload} from '../../utils/projectPayload';
export function comparePayloads(saved:ProjectPayload,draft:ProjectPayload):string[]{
 return [...new Set([...Object.keys(saved),...Object.keys(draft)])].filter(key=>JSON.stringify(saved[key as keyof ProjectPayload])!==JSON.stringify(draft[key as keyof ProjectPayload]));
}
