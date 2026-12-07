import {authorized} from './gateway-auth.server';
import type {Express} from 'express';
import {providerRegistry} from './provider-registry';
import {runMock} from './mock-gateway.server';
import type {SqliteQuota} from './sqlite-quota.server';
export function registerV11ConnectionApi(app:Express,quota:SqliteQuota){
 app.get('/api/v1.1/connections',(_req,res)=>{res.set('Cache-Control','no-store').json({mode:'free-only',budgetUsd:0,providers:providerRegistry});});
 app.post('/api/v1.1/mock', (req,res)=>{if(!authorized(req.get('authorization'),process.env.NEXUS_GATEWAY_TOKEN)||req.get('sec-fetch-site')==='cross-site'||req.get('x-nexus-local-test')!=='1'||!req.is('application/json')){res.sendStatus(403);return;}try{const result=runMock(quota);res.status(result.status).json(result.body);}catch{res.status(503).json({error:'QUOTA_UNAVAILABLE'});}});
 app.post('/api/v1.1/generate',(_req,res)=>{res.status(403).json({error:'NO_VERIFIED_FREE_ROUTE'});});
}
