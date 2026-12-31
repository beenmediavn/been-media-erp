"use client";
import { formatDateVN } from "@/lib/date-vn";
import { salaryRecordTime, type SalaryMode, type SalarySummary, type SalaryTransaction, type SalaryEntry } from "@/lib/salary-ledger";

export const salaryMoney=(n:number)=>Number(n||0).toLocaleString("vi-VN")+" đ";
export const salaryModeLabel=(mode:SalaryMode)=>mode==='all'?'Tất cả (gồm thưởng / phạt)':'Chỉ lương Job';
export function SalaryModeControl({mode,onChange}:{mode:SalaryMode;onChange:(mode:SalaryMode)=>void}){
 return <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:flex-row sm:items-center">
  <div className="flex shrink-0 rounded-lg bg-slate-100 p-1" role="group" aria-label="Chế độ tính lương">
   {(['job','all'] as const).map(m=><button key={m} type="button" aria-pressed={mode===m} onClick={()=>onChange(m)} className={`flex-1 rounded-md px-3 py-2 text-sm font-bold sm:flex-none ${mode===m?'bg-blue-600 text-white shadow':'text-slate-700 hover:bg-white'}`}>{m==='job'?'Chỉ lương Job':'Tất cả'}</button>)}
  </div><p className="text-xs text-slate-600">{mode==='job'?'Không tính thưởng, phạt check-in hay lỗi khác. Tiền đã ứng và đã trả vẫn được trừ tổng.':'Tính thưởng, phạt và phát sinh vào tổng. Không thay đổi công hoặc trạng thái từng Job.'}</p>
 </div>;
}
export function SalaryTotals({summary:s}:{summary:SalarySummary}){
 const line=(label:string,value:number,style='',muted=false)=><div className={`flex items-start justify-between gap-2 py-1.5 ${muted?'text-slate-500':''}`}><span>{label}</span><b className={`shrink-0 tabular-nums ${style}`}>{salaryMoney(value)}</b></div>;
 return <section className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
  {s.prefix&&line('Số dư chuyển từ kỳ trước',s.opening)}
  {line('Lương Job đã làm',s.job)}
  {line('Lương hậu kỳ',s.post)}
  {line('Tiền thưởng / phát sinh cộng'+(s.mode==='job'?' (chưa tính)':''),s.bonus,'text-emerald-700',s.mode==='job')}
  {line('Tiền phạt / khấu trừ'+(s.mode==='job'?' (chưa tính)':''),-s.penalty,'text-rose-700',s.mode==='job')}
  {line('Đã tạm ứng',-s.advanced,'text-amber-700')}
  {line('Đã thanh toán lương',-s.paid,'text-blue-700')}
  {s.generalPaid>0&&<p className="text-xs text-slate-500">Trong đó trả chung (không gắn riêng Job): {salaryMoney(s.generalPaid)}</p>}
  <div className="mt-2 border-t pt-2">
   {s.prefix&&line('Biến động trong kỳ',s.movement)}
   <div className="flex flex-wrap items-end justify-between gap-2 rounded-lg bg-blue-50 p-3"><div><p className="font-semibold text-slate-800">{s.balance<0?'Số dư âm chuyển kỳ sau':s.prefix?'Còn phải trả cuối kỳ':'Còn phải trả'}</p><p className="text-xs text-slate-600">{salaryModeLabel(s.mode)}</p></div><b className={`text-xl tabular-nums ${s.balance<0?'text-amber-700':'text-blue-800'}`}>{salaryMoney(s.balance)}</b></div>
  </div>
 </section>;
}
export function SalaryTransactions({transactions,mode,entries,onEdit,onDelete,busy=false}:{transactions:SalaryTransaction[];mode:SalaryMode;entries:SalaryEntry[];onEdit?:(t:SalaryTransaction)=>void;onDelete?:(t:SalaryTransaction)=>void;busy?:boolean}){
 return <div className="space-y-2">
  {transactions.length===0&&<p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-500">Không có giao dịch trong kỳ này.</p>}
  {[...transactions].reverse().map(t=><div key={t.kind+':'+t.id} className="rounded-lg border bg-white p-3 text-sm">
   <div className="flex justify-between gap-2"><div><b>{t.label}</b><p className="text-xs text-slate-500">{formatDateVN(t.date)}{t.jobTitle?' • '+t.jobTitle:''}</p></div><b className={`shrink-0 tabular-nums ${t.amount<0?'text-red-600':'text-emerald-700'}`}>{t.amount>0?'+':''}{salaryMoney(t.amount)}</b></div>
   <p className="mt-1 whitespace-pre-wrap break-words">{t.note}</p>
   <p className="text-xs text-slate-500">Người ghi nhận: {t.actor}{t.createdAt?' • '+salaryRecordTime(t.createdAt):''}</p>
   {t.raw.updated_by_name&&<p className="text-xs text-slate-500">Sửa gần nhất: {t.raw.updated_by_name}{t.raw.updated_at?' • '+salaryRecordTime(t.raw.updated_at):''}</p>}
   {t.kind==='payment'&&Array.isArray(t.raw.allocations)&&t.raw.allocations.map((a:any,i:number)=>{const e=entries.find(e=>e.key===a.key);return <p key={a.key+i} className="text-xs text-slate-600">Gắn với: {e?e.title+' • '+formatDateVN(e.date)+' • '+e.role:a.key} — {salaryMoney(a.amount)}</p>})}
   <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
    <span className="text-xs font-medium text-slate-600">{!t.eligible?'Chưa đủ điều kiện tính vào kỳ hiện tại':t.kind==='adjustment'&&mode==='job'?'Chỉ tính khi chọn Tất cả':t.kind==='payment'&&!t.raw.allocations?.length?'Đã trừ tổng, không gắn riêng Job':'Đã tính trong tổng theo chế độ đang chọn'}</span>
    {(onEdit||onDelete)&&<div className="flex gap-2">{onEdit&&<button type="button" disabled={busy} onClick={()=>onEdit(t)} className="rounded border px-3 py-1.5 text-xs font-medium text-blue-700 disabled:opacity-50">Sửa</button>}{onDelete&&<button type="button" disabled={busy} onClick={()=>onDelete(t)} className="rounded border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 disabled:opacity-50">Xóa</button>}</div>}
   </div>
  </div>)}
 </div>;
}
