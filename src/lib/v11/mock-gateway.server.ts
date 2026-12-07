import type {SqliteQuota} from './sqlite-quota.server';
export const mockRoute=Object.freeze({id:'local-mock',enabled:true,verified:true,recurring:true,zeroCost:true,hardStop:true,daily:100,monthly:1000});
export function runMock(quota:SqliteQuota){if(!quota.reserve(mockRoute.id,1))return {status:429,body:{error:'QUOTA_EXHAUSTED'}};return {status:200,body:{mode:'local-mock',text:'Local test response',externalRequests:0}};}
