import {BlompMockLedger,MOCK_STORAGE_CAP} from '../../src/lib/blompMockLedger.server';
import {DurableMultipartMock,newRecoveryOwner} from '../../src/lib/blompRecovery.server';
const [mode,quota,parts,owner]=process.argv.slice(2);
const ledger=new BlompMockLedger(quota);
if(mode==='race'){
 let count=0;
 try{for(let i=0;i<20;i++){try{ledger.reserve(Math.floor(MOCK_STORAGE_CAP*.09));count++;}catch(e){if(!(e instanceof Error)||e.message!=='MOCK_QUOTA_DENIED')throw e;}}console.log(count);}finally{ledger.close();}
}else if(mode==='crash'){
 const a=new DurableMultipartMock(parts);
 const id=ledger.reserve(1024,owner);
 ledger.advance(id,owner,'reserved','beginning');await a.begin(id);
 ledger.advance(id,owner,'beginning','active',id);await a.part(id,1,new Uint8Array(1024));
 console.log(id);
 // Genuine abrupt process termination; no finally or close.
 process.kill(process.pid,'SIGKILL');
}else throw Error('INVALID_WORKER_MODE');
