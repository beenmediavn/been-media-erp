import { workTime } from './salary-ledger';
export function salaryAttendance(employeeId:string, assignments:any[], records:any[], adjustments:any[], now=Date.now()) {
 const byId=new Map(records.filter(r=>r.employee_id===employeeId).map(r=>[r.assignment_id,r]));
 const seen=new Set<string>();
 return assignments.filter(a=>a.employee_id===employeeId&&a.jobs&&!a.jobs.deleted_at&&!/hủy|huỷ|cancel/i.test(a.jobs.status||'')).filter(a=>{if(seen.has(a.id))return false;seen.add(a.id);return true;}).map(a=>{
  const date=a.job_days?.shooting_date||''; const r=byId.get(a.id); const ended=workTime(date,a.job_days?.end_time)<=now;
  const status=r?.status==='absent'?'absent':r?.check_in_at||r?.check_out_at||r?.status==='confirmed_worked'?'worked':ended?'unconfirmed':'upcoming';
  const check=r?.check_in_at&&r?.check_out_at?'complete':!ended?'pending':r?.check_in_at?'missing_out':r?.check_out_at?'missing_in':'missing_both';
  const penalties=adjustments.filter(x=>x.employee_id===employeeId&&(x.attendance_assignment_id===a.id||(!x.attendance_assignment_id&&x.job_id===a.job_id&&x.adjustment_date===date))&&x.adjustment_type==='penalty');
  const reasons=[Number(r?.late_minutes)>0?`Muộn ${r.late_minutes} phút`:'',ended&&r?.check_in_at&&!r?.check_in_customer_url?'Thiếu ảnh khách':'',ended&&r?.check_in_at&&!r?.check_out_at?'Thiếu check-out':'',r?.status==='penalized'?'Đã ghi nhận vi phạm':'',...penalties.map(x=>x.note||'Vi phạm đã ghi nhận')].filter(Boolean);
  const violation=reasons.length?'yes':ended&&status==='worked'&&r?.check_out_at&&r?.check_in_customer_url?'no':'unknown';
  return {id:a.id,jobId:a.job_id,date,ended,check,checkIn:r?.check_in_at,checkOut:r?.check_out_at,title:a.jobs.event_name||a.jobs.customer_name||'Job',role:a.role,status,violation,reasons,amount:Number(a.salary_amount||0)};
 }).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
}
