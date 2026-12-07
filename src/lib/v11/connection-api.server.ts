import type {Express} from 'express';
import {providerRegistry} from './provider-registry';
// Public metadata only. No credentials, dispatch, or client-controlled tariff policy.
export function registerV11ConnectionApi(app:Express){
 app.get('/api/v1.1/connections',(_req,res)=>{res.set('Cache-Control','no-store').json({mode:'free-only',budgetUsd:0,providers:providerRegistry});});
 app.post('/api/v1.1/generate',(_req,res)=>{res.status(403).json({error:'NO_VERIFIED_FREE_ROUTE'});});
}
