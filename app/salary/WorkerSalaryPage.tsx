"use client";
import { useEffect,useState } from 'react';
import MainLayout from '../components/layout/MainLayout';
import SalaryLedgerDetail from '../components/SalaryLedgerDetail';
import { salaryLedger } from '@/lib/salary-ledger';
import { fetchAll } from "@/lib/fetch-all";
import { supabase } from '@/lib/supabase';
import type { AppUser } from '@/lib/auth';
const money=(v:number)=>v.toLocaleString('vi-VN')+' đ';
export default function WorkerSalaryPage({user}:{user:AppUser}) {
 const [data,setData]=useState<any>(null),[error,setError]=useState('');
 useEffect(()=>{let active=true;(async()=>{
 const r=await Promise.all([
 fetchAll(supabase.from('job_assignments').select('*,jobs(event_name,customer_name,status,deleted_at),job_days(shooting_date,start_time,end_time)').eq('employee_id',user.id)),
 fetchAll(supabase.from('salary_advances').select('*').eq('employee_id',user.id)),
 fetchAll(supabase.from('salary_payments').select('*').eq('employee_id',user.id)),
 fetchAll(supabase.from('salary_adjustments').select('*,jobs(event_name,customer_name)').eq('employee_id',user.id)),
 fetchAll(supabase.from('job_post_productions').select('*,jobs(event_name,customer_name,deleted_at)').eq('assigned_user_id',user.id)),
 fetchAll(supabase.from('attendance_records').select('id,employee_id,assignment_id,job_id,job_day_id,check_in_at,check_out_at,check_in_customer_url,late_minutes,status').eq('employee_id',user.id))]);
 if(!active)return;
 const failure=r.slice(0,4).find(x=>x.error)?.error;
 if(failure){setError(failure.message);return;}
 const [a,v,p,adj,post]=r.map(x=>x.data||[]);
 setData({ledger:salaryLedger(user.id,a,post,adj,v,p),advances:v,payments:p,adjustments:adj,assignments:a,attendance:r[5].data||[],attendanceError:r[5].error?.message||''});
 })();return()=>{active=false;};},[user.id]);
 return <MainLayout><div className="mx-auto max-w-6xl space-y-5"><h1 className="text-2xl font-bold">Lương của tôi</h1><p className="text-slate-500">{user.full_name} • Công đã làm và số dư cộng dồn qua các tháng.</p>{error&&<p role="alert" className="text-red-600">Không tải đủ dữ liệu: {error}</p>}{!data&&!error&&<p>Đang tải lương…</p>}{data&&<><div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{[['Công đã làm sau thưởng/phạt',data.ledger.earned],['Đã ứng',data.ledger.advanced],['Đã thanh toán',data.ledger.paid],['Số dư còn nhận',data.ledger.balance]].map(([label,value])=><div key={label} className="rounded-xl bg-white p-4 shadow"><p className="text-sm text-slate-500">{label}</p><b>{money(Number(value))}</b></div>)}</div><div className="rounded-2xl bg-white p-4 shadow"><SalaryLedgerDetail ledger={data.ledger} employeeId={user.id} payments={data.payments} advances={data.advances} adjustments={data.adjustments} assignments={data.assignments} attendance={data.attendance} attendanceError={data.attendanceError}/></div></>}</div></MainLayout>;
}
