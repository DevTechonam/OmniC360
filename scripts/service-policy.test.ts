import {expect,test} from 'bun:test';
import {defaults,outcome,serviceMinutes,serviceSettings} from '../packages/web/src/api/services/service-policy';
const utc=Date.parse;
const business={...defaults.sla,calendar:'business' as const};
test('UTC business clock ignores weekends, overnight and off-hours',()=>{
 expect(serviceMinutes(utc('2026-11-27T16:00Z'),utc('2026-11-30T10:30Z'),business)).toBe(150);
 expect(serviceMinutes(utc('2026-11-29T09:00Z'),utc('2026-11-29T17:00Z'),business)).toBe(0);
 expect(serviceMinutes(utc('2026-11-27T16:00Z'),utc('2026-12-07T10:30Z'),business)).toBe(2550);
});
test('distinguishes pending, completed on time, and breach',()=>{
 const start=utc('2026-11-27T16:00Z'),deadline=utc('2026-11-27T17:00Z');
 expect(outcome(start,deadline-60000,null,business,'response').outcome).toBe('pending');
 expect(outcome(start,deadline,null,business,'response').outcome).toBe('breached');
 expect(outcome(start,deadline,deadline,business,'response').outcome).toBe('met');
 expect(outcome(start,deadline,deadline+60000,defaults.sla,'response').outcome).toBe('breached');
});
test('rejects invalid error budgets, schedule and escalation settings',()=>{
 expect(serviceSettings.safeParse({section:'slo',config:{target:99.99,budget:1}}).success).toBe(false);
 expect(serviceSettings.safeParse({section:'slo',config:{target:97.53,budget:2.47}}).success).toBe(true);
 expect(serviceSettings.safeParse({section:'sla',config:{...business,start:'17:00',end:'09:00'}}).success).toBe(false);
 expect(serviceSettings.safeParse({section:'rules',config:{rules:[{metric:'response',priority:'any',delay:-1,team:'Ops'}]}}).success).toBe(false);
});
