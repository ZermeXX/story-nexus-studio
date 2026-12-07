import {SqliteQuota} from '../../src/lib/v11/sqlite-quota.server';
import {mockRoute} from '../../src/lib/v11/mock-gateway.server';
const q=new SqliteQuota(process.argv[2],[mockRoute]);let n=0;try{for(let i=0;i<40;i++)if(q.reserve(mockRoute.id,1,new Date('2026-12-01')))n++;console.log(n);}finally{q.close();}
