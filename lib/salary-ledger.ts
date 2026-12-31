import { salaryPaymentRecords } from "./salary-cash-flow";

// Job amounts are immutable in this ledger. Only explicit payment allocations
// change the paid amount of a Job. General payments, advances, and adjustments
// are separate cash/adjustment records; they affect totals, never individual Jobs.
export const vnToday = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
export function workTime(date?: string, time?: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return NaN;
  return Date.parse(`${date}T${String(time || '23:59').slice(0, 5)}:00+07:00`);
}
export function assignmentCompleted(a: any, now = Date.now()) {
  const status = String(a.jobs?.status || '').toLowerCase();
  return !!a.jobs && !a.jobs.deleted_at && !/hủy|huỷ|cancel/.test(status) && workTime(a.job_days?.shooting_date, a.job_days?.end_time) <= now;
}
export type SalaryMode = 'job'|'all';
// Existing schema stores created_at without timezone (Supabase default UTC).
export const salaryRecordTime=(value?:string)=>{if(!value)return '';const text=String(value);const date=new Date(/(?:Z|[+-]\d{2}(?::?\d{2})?)$/i.test(text)?text:text.replace(' ','T')+'Z');return Number.isNaN(date.getTime())?text:date.toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'});};
export type SalaryEntry = { key: string; id: string; date: string; title: string; role: string; kind: 'job'|'post'; amount: number; paid: number; remaining: number; job_id?: string; raw: any };
export type SalaryTransaction = { id:string; kind:'payment'|'advance'|'adjustment'; date:string; label:string; amount:number; note:string; jobTitle:string; actor:string; createdAt:string; eligible:boolean; raw:any };
const number = (value:any) => Number(value || 0);
const unique = (rows:any[]) => Array.from(new Map(rows.map((r,i)=>[r.id || '__row_'+i,r])).values());
const sortByDate = (a:{date:string;id:string}, b:{date:string;id:string}) => a.date.localeCompare(b.date)||a.id.localeCompare(b.id);
const applyByDate = (date:string, today:string) => !date || date <= today;

export function salaryLedger(employeeId: string, assignments: any[], posts: any[], adjustments: any[], advances: any[], payments: any[], now = Date.now()) {
  const today=vnToday(new Date(now));
  const entries: SalaryEntry[] = [];
  const upcoming: any[] = [];
  const seen = new Set<string>();
  for (const a of assignments.filter(a => a.employee_id === employeeId && a.jobs && !a.jobs.deleted_at && !/hủy|huỷ|cancel/.test(String(a.jobs.status || '').toLowerCase())).sort((a,b)=>String(a.id).localeCompare(String(b.id)))) {
    const identity = [a.job_id,a.job_day_id || a.job_days?.shooting_date,a.employee_id,a.role,a.work_location_name,a.work_location_address,a.job_days?.start_time,a.job_days?.end_time].join('|');
    if (seen.has(identity)) continue;
    seen.add(identity);
    if (!assignmentCompleted(a, now)) { upcoming.push(a); continue; }
    entries.push({key:`job:${a.id}`,id:a.id,date:a.job_days.shooting_date,title:a.jobs.event_name || a.jobs.customer_name || 'Job',role:a.role,kind:'job',amount:number(a.salary_amount),paid:0,remaining:0,job_id:a.job_id,raw:a});
  }
  for (const p of unique(posts).filter(p => (p.assigned_user_id || p.employee_id) === employeeId && p.status === 'COMPLETED' && p.jobs && !p.jobs.deleted_at && !/hủy|huỷ|cancel/.test(String(p.jobs.status||'')) && p.completed_at && Date.parse(p.completed_at) <= now)) {
    entries.push({key:`post:${p.id}`,id:p.id,date:vnToday(new Date(p.completed_at)),title:p.jobs.event_name || p.jobs.customer_name || 'Hậu kỳ',role:p.type === 'EDIT_VIDEO'?'Edit Video':'Photoshop',kind:'post',amount:number(p.actual_price ?? p.default_price),paid:0,remaining:0,job_id:p.job_id,raw:p});
  }
  entries.sort((a,b)=>a.date.localeCompare(b.date)||a.key.localeCompare(b.key));
  for (const e of entries) e.remaining=Math.max(e.amount,0);
  const completedJobIds = new Set(entries.map(e=>e.job_id));
  const allAdjustments=unique(adjustments.filter(a=>a.employee_id===employeeId));
  const adj=allAdjustments.filter(a=>applyByDate(a.adjustment_date,today)&&(!a.job_id||completedJobIds.has(a.job_id)));
  const adv=unique(advances.filter(a=>a.employee_id===employeeId));
  const pay=salaryPaymentRecords(payments.filter(p=>p.employee_id===employeeId)).sort((a,b)=>String(a.payment_date||'').localeCompare(String(b.payment_date||''))||String(a.created_at||a.id).localeCompare(String(b.created_at||b.id)));
  const activePayments=pay.filter(p=>applyByDate(p.payment_date,today));
  // No FIFO fallback. Preserve existing explicit allocations (even partial).
  for (const p of activePayments) {
    let budget=Math.max(number(p.amount),0);
    for (const allocation of Array.isArray(p.allocations)?p.allocations:[]) {
      const e=entries.find(e=>e.key===allocation.key);
      const reserved=Math.min(budget,Math.max(number(allocation.amount),0));
      if(e){const used=Math.min(e.remaining,reserved);e.paid+=used;e.remaining-=used;}
      budget-=reserved;
    }
  }
  const transactionBase=(r:any)=>({id:r.id,date:'',note:String(r.note||'').trim()||'Chưa có ghi chú',jobTitle:r.jobs?.event_name||r.jobs?.customer_name||assignments.find(a=>a.job_id===r.job_id)?.jobs?.event_name||'',actor:r.created_by_name||'Không rõ (giao dịch cũ)',createdAt:r.created_at||'',raw:r});
  const transactions:SalaryTransaction[]=[
    ...allAdjustments.map(r=>({...transactionBase(r),kind:'adjustment' as const,date:r.adjustment_date||'',label:number(r.amount)<0?'Phạt / khấu trừ':'Thưởng / phát sinh',amount:number(r.amount),eligible:adj.some(a=>a.id===r.id)})),
    ...adv.map(r=>({...transactionBase(r),kind:'advance' as const,date:r.advance_date||'',label:'Tạm ứng lương',amount:-number(r.amount),eligible:applyByDate(r.advance_date,today)})),
    ...pay.map(r=>({...transactionBase(r),kind:'payment' as const,date:r.payment_date||'',label:r.allocations?.length?'Thanh toán theo Job':'Thanh toán lương chung',amount:-number(r.amount),eligible:applyByDate(r.payment_date,today)})),
  ].sort(sortByDate);
  const data={entries,upcoming,adjustments:adj,transactions};
  const jobOnly=salarySummary(data,'job');
  const all=salarySummary(data,'all');
  return {...data,jobOnly,all,earned:jobOnly.earned,advanced:jobOnly.advanced,paid:jobOnly.paid,balance:jobOnly.balance,remaining:jobOnly.remaining,overpaid:jobOnly.overpaid};
}
export type SalaryLedger = ReturnType<typeof salaryLedger>;

// Periods use transaction dates and preserve credit/debt carried over.
// A monthly/annual closing balance is opening balance + movement, not a
// second allocation of the same payments to that month's Jobs.
export function salarySummary(ledger:{entries:SalaryEntry[];transactions:SalaryTransaction[]}, mode:SalaryMode='job', prefix='') {
  const inPeriod=(date:string)=>!prefix||date.startsWith(prefix);
  const earlier=(date:string)=>!!prefix&&date<prefix;
  const counts=(t:SalaryTransaction)=>t.eligible&&(t.kind!=='adjustment'||mode==='all');
  const entries=ledger.entries.filter(e=>inPeriod(e.date));
  const transactions=ledger.transactions.filter(t=>inPeriod(t.date));
  const active=transactions.filter(t=>t.eligible);
  const job=entries.filter(e=>e.kind==='job').reduce((s,e)=>s+e.amount,0);
  const post=entries.filter(e=>e.kind==='post').reduce((s,e)=>s+e.amount,0);
  const bonus=active.filter(t=>t.kind==='adjustment'&&t.amount>0).reduce((s,t)=>s+t.amount,0);
  const penalty=-active.filter(t=>t.kind==='adjustment'&&t.amount<0).reduce((s,t)=>s+t.amount,0)||0;
  const advanced=-active.filter(t=>t.kind==='advance').reduce((s,t)=>s+t.amount,0)||0;
  const paid=-active.filter(t=>t.kind==='payment').reduce((s,t)=>s+t.amount,0)||0;
  const generalPaid=-active.filter(t=>t.kind==='payment'&&!t.raw.allocations?.length).reduce((s,t)=>s+t.amount,0)||0;
  const opening=ledger.entries.filter(e=>earlier(e.date)).reduce((s,e)=>s+e.amount,0)+ledger.transactions.filter(t=>earlier(t.date)&&counts(t)).reduce((s,t)=>s+t.amount,0);
  const earned=job+post+(mode==='all'?bonus-penalty:0);
  const movement=earned-advanced-paid;
  const balance=opening+movement;
  return {mode,prefix,entries,transactions,job,post,bonus,penalty,advanced,paid,generalPaid,opening,earned,movement,balance,remaining:Math.max(balance,0),overpaid:Math.max(-balance,0)};
}
export type SalarySummary = ReturnType<typeof salarySummary>;

export function paymentAllocations(entries: SalaryEntry[], amount: number) {
  let pool=Math.max(amount,0);
  return entries.filter(e=>e.remaining>0).map(e=>{const used=Math.min(pool,e.remaining);pool-=used;return {key:e.key,amount:used};}).filter(a=>a.amount>0);
}
