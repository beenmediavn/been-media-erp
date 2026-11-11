"use client";
import { formatDateVN } from '@/lib/date-vn';
export default function WorkerCrew({job, userId}:{job:any;userId:string}) {
  return <section className="rounded-xl border bg-slate-50 p-3 space-y-3"><h3 className="font-bold">Ekip cùng làm</h3>{(job?.job_days || []).map((day:any)=><div key={day.id}><p className="font-semibold text-blue-700">{formatDateVN(day.shooting_date)} • {day.start_time?.slice(0,5)}–{day.end_time?.slice(0,5)}</p>{(day.job_assignments||[]).map((a:any)=><p key={a.id} className="mt-1 text-sm"><b>{a.employees?.full_name || 'Nhân sự'}{a.employee_id===userId?' (Bạn)':''}</b> • {a.role} • {a.work_location_name || 'Địa điểm chính'}</p>)}{!day.job_assignments?.length&&<p className="text-slate-500">Chưa có phân công.</p>}</div>)}</section>;
}
