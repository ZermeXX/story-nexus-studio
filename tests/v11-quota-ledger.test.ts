import {test,expect} from 'bun:test';
import {QuotaLedger} from '../src/lib/v11/quota-ledger.server';
const route={id:'mock',enabled:true,verified:true,recurring:true,zeroCost:true,hardStop:true,daily:100,monthly:200};
test('empty policy denies',()=>expect(new QuotaLedger().reserve('mock',1)).toBe(false));
test('daily and monthly reservations',()=>{const l=new QuotaLedger([route]);expect(l.reserve('mock',90,new Date('2026-12-01'))).toBe(true);expect(l.reserve('mock',1,new Date('2026-12-01'))).toBe(false);expect(l.reserve('mock',90,new Date('2026-12-02'))).toBe(true);expect(l.reserve('mock',1,new Date('2026-12-03'))).toBe(false);expect(l.reserve('mock',90,new Date('2027-01-01'))).toBe(true)});
test('unknown and unsafe policies deny',()=>{expect(new QuotaLedger([{...route,hardStop:false}]).reserve('mock',1)).toBe(false);expect(new QuotaLedger([route]).reserve('unknown',1)).toBe(false);expect(new QuotaLedger([route]).reserve('mock',NaN)).toBe(false)});
