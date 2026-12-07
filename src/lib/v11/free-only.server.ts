import type {RequestHandler} from 'express';
export function createFreeOnly(recordBlocked:()=>void):RequestHandler{return (req,res,next)=>{
 res.set('Content-Security-Policy',"default-src 'self'; connect-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob: data:; font-src 'self' data:; frame-src 'none'; form-action 'self'; object-src 'none'; base-uri 'self'; worker-src 'none'");
 const path=req.path.toLowerCase();
 if(path==='/api'||path.startsWith('/api/')){
 if((req.method==='GET'&&path==='/api/v1.1/connections')||(req.method==='POST'&&path==='/api/v1.1/mock')){next();return;}
 try{recordBlocked();}catch{res.status(503).json({error:'AUDIT_UNAVAILABLE'});return;}
 res.status(403).json({error:'FREE_ONLY_NO_VERIFIED_ROUTE'});return;
 }next();
};}
