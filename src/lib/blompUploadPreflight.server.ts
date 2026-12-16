import {authorized} from './v11/gateway-auth.server';
import {canReserve,type Policy} from './v11/quota-guard';

// Unmounted contract: the current FREE ONLY middleware blocks this route.
// Client-supplied quota assertions must never be accepted as provider evidence.
export function assertBlompUploadPreflight(header:string|undefined,secret:string|undefined,policy:Policy|undefined):never{
 if(!authorized(header,secret))throw Error('UNAUTHORIZED');
 if(!policy||!canReserve(policy))throw Error('UNVERIFIED_FREE_QUOTA');
 // No verified provider quota source, persistent reservation or live adapter yet.
 throw Error('BLOMP_UPLOAD_TRANSPORT_DISABLED');
}
