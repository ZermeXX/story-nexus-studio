import {BlompMockLedger} from '../../src/lib/blompMockLedger.server';
import {DurableMultipartMock} from '../../src/lib/blompRecovery.server';
import {startBlompLoopbackMock} from '../../src/lib/blompLoopback.server';
const [q,p,owner]=process.argv.slice(2);
const s=await startBlompLoopbackMock({ledger:new BlompMockLedger(q),adapter:new DurableMultipartMock(p),owner,html:'',script:''});
console.log(JSON.stringify({origin:s.origin,session:s.session}));
