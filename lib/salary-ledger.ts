import { salaryPaymentRecords } from "./salary-cash-flow";

// One all-time ledger; month filters are applied only after allocation.
export const vnToday = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
export function workTime(date?: string, time?: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return NaN;
  return Date.parse(`${date}T${String(time || '23:59').slice(0, 5)}:00+07:00`);
}
export function assignmentCompleted(a: any, now = Date.now()) {
  const status = String(a.jobs?.status || '').toLowerCase();
  if (!a.jobs || a.jobs.deleted_at || /hủy|huỷ|cancel/.test(status)) return false;
  // A completed contract never makes future sessions eligible.
  return workTime(a.job_days?.shooting_date, a.job_days?.end_time) <= now;
}
export type SalaryEntry = { key: string; id: string; date: string; title: string; role: string; kind: 'job'|'post'|'adjustment'; amount: number; paid: number; remaining: number; job_id?: string; raw: any };
export function salaryLedger(employeeId: string, assignments: any[], posts: any[], adjustments: any[], advances: any[], payments: any[], now = Date.now()) {
  const entries: SalaryEntry[] = [];
  const upcoming: any[] = [];
  const seen = new Set<string>();
  for (const a of assignments.filter(a => a.employee_id === employeeId && a.jobs && !a.jobs.deleted_at && !/hủy|huỷ|cancel/.test(String(a.jobs.status || '').toLowerCase()))) {
    const identity = [a.job_id,a.job_day_id || a.job_days?.shooting_date,a.employee_id,a.role,a.work_location_name,a.work_location_address,a.job_days?.start_time,a.job_days?.end_time].join('|');
    if (seen.has(identity)) continue;
    seen.add(identity);
    if (!assignmentCompleted(a, now)) { upcoming.push(a); continue; }
    entries.push({ key: `job:${a.id}`, id: a.id, date: a.job_days.shooting_date, title: a.jobs.event_name || a.jobs.customer_name || 'Job', role: a.role, kind:'job', amount:Number(a.salary_amount || 0), paid:0, remaining:0, job_id:a.job_id, raw:a });
  }
  for (const p of posts.filter(p => (p.assigned_user_id || p.employee_id) === employeeId && p.status === 'COMPLETED' && p.jobs && !p.jobs.deleted_at && p.completed_at && Date.parse(p.completed_at) <= now)) {
    entries.push({key:`post:${p.id}`,id:p.id,date:p.completed_at.slice(0,10), title:p.jobs.event_name || p.jobs.customer_name || 'Hậu kỳ',role:p.type === 'EDIT_VIDEO'?'Edit Video':'Photoshop',kind:'post', amount:Number(p.actual_price ?? p.default_price ?? 0),paid:0,remaining:0,job_id:p.job_id,raw:p});
  }
  const completedJobIds = new Set(entries.map(e => e.job_id));
  const adj = adjustments.filter(a => a.employee_id === employeeId && a.adjustment_date <= vnToday(new Date(now)) && (!a.job_id || completedJobIds.has(a.job_id)));
  for (const a of adj.filter(a=>Number(a.amount)>0)) entries.push({key:`adjustment:${a.id}`,id:a.id,date:a.adjustment_date,title:a.note || 'Thưởng / phát sinh',role:'Thưởng / phát sinh',kind:'adjustment',amount:Number(a.amount),paid:0,remaining:0,job_id:a.job_id,raw:a});
  entries.sort((a,b)=>a.date.localeCompare(b.date)||a.key.localeCompare(b.key));
  for (const e of entries) e.remaining = Math.max(e.amount,0);
  const pay = salaryPaymentRecords(payments.filter(p=>p.employee_id===employeeId)).sort((a,b)=>String(a.payment_date).localeCompare(String(b.payment_date))||String(a.created_at||a.id).localeCompare(String(b.created_at||b.id)));
  let legacyCredit = advances.filter(a=>a.employee_id===employeeId).reduce((s,a)=>s+Number(a.amount||0),0) - adj.filter(a=>Number(a.amount)<0).reduce((s,a)=>s+Number(a.amount),0);
  // Explicit allocations reserve their own sessions before old unlinked transactions.
  for (const p of pay) {
    let budget = Math.max(Number(p.amount||0),0);
    for (const allocation of Array.isArray(p.allocations) ? p.allocations : []) {
      const e = entries.find(e=>e.key===allocation.key);
      const used = e ? Math.min(e.remaining,budget,Math.max(Number(allocation.amount||0),0)) : 0;
      if (e) { e.paid+=used; e.remaining-=used; }
      budget-=used;
    }
    legacyCredit+=budget;
  }
  for (const e of entries) { const used=Math.min(e.remaining,Math.max(legacyCredit,0)); e.paid+=used;e.remaining-=used;legacyCredit-=used; }
  const earned = entries.reduce((s,e)=>s+e.amount,0) + adj.filter(a=>Number(a.amount)<0).reduce((s,a)=>s+Number(a.amount),0);
  const advanced = advances.filter(a=>a.employee_id===employeeId).reduce((s,a)=>s+Number(a.amount||0),0);
  const paid = pay.reduce((s,p)=>s+Number(p.amount||0),0);
  return {entries,upcoming,adjustments:adj,earned,advanced,paid,balance:earned-advanced-paid,remaining:Math.max(earned-advanced-paid,0),overpaid:Math.max(advanced+paid-earned,0)};
}
export function paymentAllocations(entries: SalaryEntry[], amount: number) {
  let pool=amount;
  return entries.filter(e=>e.remaining>0).map(e=>{const used=Math.min(pool,e.remaining);pool-=used;return {key:e.key,amount:used};}).filter(a=>a.amount>0);
}
