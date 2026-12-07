import type {RequestHandler} from 'express';
// Default deny every API route except read-only catalog. No environment override.
export const freeOnly:RequestHandler=(req,res,next)=>{
 const path=req.path.toLowerCase();
 if(path==='/api'||path.startsWith('/api/')){
 if(req.method==='GET'&&path==='/api/v1.1/connections'){next();return;}
 res.status(403).json({error:'FREE_ONLY_NO_VERIFIED_ROUTE'});return;
 }
 next();
};
