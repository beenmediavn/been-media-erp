"use client";

import { useEffect, useMemo, useState } from "react";
import MainLayout from "../components/layout/MainLayout";
import { expenseCashFlow } from "@/lib/salary-cash-flow";
import { salaryLedger, salarySummary, type SalaryMode, type SalaryTransaction } from "@/lib/salary-ledger";
import Link from "next/link";
import { SalaryModeControl } from "../components/SalarySummary";
import { lastShootingDates, reconcileReportPayments } from "@/lib/job-financial-period";
import { fetchSalaryPosts } from "@/lib/fetch-salary-posts";
import { fetchAll } from "@/lib/fetch-all";
import { supabase } from "@/lib/supabase";

const money=(v:any)=>Number(v||0).toLocaleString("vi-VN")+" đ";
const now=new Date();

export default function ReportsPage(){
 const [detail,setDetail]=useState<string|null>(null);
 const [salaryMode,setSalaryMode]=useState<SalaryMode>("job");
 const [employees,setEmployees]=useState<any[]>([]),[adjustments,setAdjustments]=useState<any[]>([]),[posts,setPosts]=useState<any[]>([]);
 const [loadError,setLoadError]=useState("");
 const [year,setYear]=useState(now.getFullYear()); const [month,setMonth]=useState<number|"all">("all");
 const [jobs,setJobs]=useState<any[]>([]),[days,setDays]=useState<any[]>([]),[paymentRecords,setPayments]=useState<any[]>([]),[assignments,setAssignments]=useState<any[]>([]),[salaryPayments,setSalaryPayments]=useState<any[]>([]),[advances,setAdvances]=useState<any[]>([]),[tx,setTx]=useState<any[]>([]);
 useEffect(()=>{(async()=>{const r=await Promise.all([fetchAll(supabase.from("jobs").select("*").is("deleted_at",null)),fetchAll(supabase.from("job_days").select("*").order("shooting_date")),fetchAll(supabase.from("customer_payments").select("*")),fetchAll(supabase.from("job_assignments").select("*")),fetchAll(supabase.from("salary_payments").select("*")),fetchAll(supabase.from("salary_advances").select("*")),fetchAll(supabase.from("finance_transactions").select("*")),fetchAll(supabase.from("employees").select("id,full_name").is("deleted_at",null)),fetchAll(supabase.from("salary_adjustments").select("*")),fetchSalaryPosts()]);const failed=r.find(x=>x.error);if(failed?.error){setLoadError(failed.error.message);return;}setEmployees(r[7].data||[]);setAdjustments(r[8].data||[]);setPosts(r[9].data||[]);const activeJobs=r[0].data||[];const activeIds=new Set(activeJobs.map((j:any)=>j.id));setJobs(activeJobs);setDays((r[1].data||[]).filter((d:any)=>activeIds.has(d.job_id)));setPayments((r[2].data||[]).filter((x:any)=>!x.job_id||activeIds.has(x.job_id)));setAssignments((r[3].data||[]).filter((a:any)=>activeIds.has(a.job_id)));setSalaryPayments(r[4].data||[]);setAdvances(r[5].data||[]);setTx(r[6].data||[])})()},[]);
 const prefix=month==="all"?`${year}-`:`${year}-${String(month).padStart(2,"0")}`;
 const inPeriod=(v:any)=>String(v||"").startsWith(prefix);
 const closingDates = useMemo(() => lastShootingDates(days), [days]);
 const { payments, excluded } = useMemo(() => reconcileReportPayments(paymentRecords), [paymentRecords]);
 const excludedInPeriod = excluded.filter(p => inPeriod(p.payment_date));
 const excludedAmount = excludedInPeriod.reduce((sum, p) => sum + Number(p.amount), 0);
 const periodJobs=jobs.filter(j=>inPeriod(closingDates.get(j.id)));
 const revenue=periodJobs.reduce((s,j)=>s+Number(j.total_price||0),0);
 const customerCollected=payments.filter(p=>inPeriod(p.payment_date)).reduce((s,p)=>s+Number(p.amount||0),0);
 const otherIncome=tx.filter(t=>t.transaction_type==="income"&&t.source_type!=="customer_payment"&&inPeriod(t.transaction_date)).reduce((s,t)=>s+Number(t.amount||0),0);
 const cashExpenses = useMemo(() => expenseCashFlow(tx, salaryPayments, advances), [tx, salaryPayments, advances]);
 const operatingExpense = cashExpenses.operating.filter(t => inPeriod(t.transaction_date)).reduce((sum, t) => sum + Number(t.amount || 0), 0);
 const salaryPaid = cashExpenses.salary.filter(p => inPeriod(p.date)).reduce((sum, p) => sum + Number(p.amount || 0), 0)
   + cashExpenses.salaryFinanceOnly.filter(t => inPeriod(t.transaction_date)).reduce((sum, t) => sum + Number(t.amount || 0), 0);
 const customerDebt=periodJobs.reduce((s,j)=>s+Math.max(Number(j.debt||0),0),0);
 const enriched=assignments.map(a=>({...a,jobs:jobs.find(j=>j.id===a.job_id),job_days:days.find(d=>d.id===a.job_day_id)}));
 const ledgers=employees.map(e=>({...e,ledger:salaryLedger(e.id,enriched,posts,adjustments,advances,salaryPayments)}));
 const periodEntries=ledgers.flatMap(e=>e.ledger.entries.filter((x:any)=>inPeriod(x.date)).map((x:any)=>({...x,employee:e.full_name})));
 const summaries=ledgers.map(e=>({...e,summary:salarySummary(e.ledger,salaryMode,prefix)}));
 const salaryGenerated=summaries.reduce((s,e)=>s+e.summary.earned,0);
 const salaryDue=summaries.reduce((s,e)=>s+e.summary.remaining,0);
 const totalCashIn=customerCollected+otherIncome,totalCashOut=operatingExpense+salaryPaid,netCash=totalCashIn-totalCashOut,estimatedProfit=revenue+otherIncome-operatingExpense-salaryGenerated;
 const monthly=Array.from({length:12},(_,i)=>{const p=`${year}-${String(i+1).padStart(2,"0")}`;const js=jobs.filter(j=>closingDates.get(j.id)?.startsWith(p));return {m:i+1,revenue:js.reduce((s,j)=>s+Number(j.total_price||0),0),collected:payments.filter(x=>String(x.payment_date||"").startsWith(p)).reduce((s,x)=>s+Number(x.amount||0),0),debt:js.reduce((s,j)=>s+Math.max(Number(j.debt||0),0),0),expense:cashExpenses.operating.filter(x=>String(x.transaction_date||"").startsWith(p)).reduce((s,x)=>s+Number(x.amount||0),0)};});
 type DetailRow={id:string;label:string;date?:string;amount:number;href?:string};
 const jobRows:DetailRow[]=periodJobs.map(j=>({id:j.id,date:closingDates.get(j.id),label:`${j.customer_name||''} • ${j.event_name||j.job_code||''}`,amount:Number(j.total_price||0),href:'/job?open='+j.id}));
 const debtRows:DetailRow[]=periodJobs.filter(j=>Number(j.debt)>0).map(j=>({id:j.id,date:closingDates.get(j.id),label:`${j.customer_name||''} • ${j.event_name||j.job_code||''} • Đã thu: ${money(Number(j.total_price||0)-Number(j.debt||0))}`,amount:Number(j.debt),href:'/job?open='+j.id}));
 const collectedRows:DetailRow[]=payments.filter(p=>inPeriod(p.payment_date)).map(p=>({id:p.id,date:p.payment_date,label:[jobs.find(j=>j.id===p.job_id)?.event_name||'Thu khách',p.payment_type,p.note].filter(Boolean).join(' • '),amount:Number(p.amount),href:p.job_id?'/job?open='+p.job_id:undefined}));
 const otherRows:DetailRow[]=tx.filter(t=>t.transaction_type==='income'&&t.source_type!=='customer_payment'&&inPeriod(t.transaction_date)).map(t=>({id:t.id,date:t.transaction_date,label:t.description||t.category||'Thu khác',amount:Number(t.amount)}));
 const expenseRows:DetailRow[]=cashExpenses.operating.filter(t=>inPeriod(t.transaction_date)).map(t=>({id:t.id,date:t.transaction_date,label:t.description||t.category||'Chi phí',amount:Number(t.amount)}));
 const paidRows: DetailRow[] = [
   ...cashExpenses.salary.filter(p => inPeriod(p.date)).map(p => ({
     id: p.source + p.id,
     date: p.date,
     label: [employees.find(e => e.id === p.employee_id)?.full_name || 'Nhân sự', p.type,
       p.allocations?.length ? `${p.allocations.length} khoản công` : p.note].filter(Boolean).join(' • '),
     amount: Number(p.amount),
     href: '/salary',
   })),
   ...cashExpenses.salaryFinanceOnly.filter(t => inPeriod(t.transaction_date)).map(t => ({
     id: t.id, date: t.transaction_date, label: t.description || t.category || 'Chi lương',
     amount: Number(t.amount), href: '/salary',
   })),
 ];
 const generatedRows:DetailRow[]=periodEntries.map(e=>({id:e.key,date:e.date,label:`${e.employee} • ${e.title} • ${e.role}`,amount:e.amount,href:'/salary'}));
 const adjustmentRows:DetailRow[]=salaryMode==='all'?summaries.flatMap(e=>e.summary.transactions.filter((t:SalaryTransaction)=>t.kind==='adjustment'&&t.eligible).map((t:SalaryTransaction)=>({id:t.id,date:t.date,label:e.full_name+' • '+t.label+' • '+t.note,amount:t.amount}))):[];
 const negate=(rows:DetailRow[])=>rows.map(r=>({...r,amount:-r.amount}));
 const details:Record<string,DetailRow[]>={'Tổng giá trị job':jobRows,'Đã thu khách':collectedRows,'Khách còn nợ':debtRows,'Cần trả thợ':summaries.filter(e=>e.summary.remaining>0).map(e=>({id:e.id,label:e.full_name+' • Số dư cuối kỳ (gồm chuyển kỳ trước)',amount:e.summary.remaining,href:'/salary'})),'Thu khác':otherRows,'Chi phí hoạt động':expenseRows,'Đã trả/ứng thợ':paidRows,'Lợi nhuận dự kiến':[...jobRows,...otherRows,...negate(expenseRows),...negate(generatedRows),...negate(adjustmentRows)],'Tiền vào':[...collectedRows,...otherRows],'Tiền ra':[...expenseRows,...paidRows],'Còn lại':[...collectedRows,...otherRows,...negate(expenseRows),...negate(paidRows)]};
 return <MainLayout>{loadError&&<p role="alert" className="bg-red-50 p-3 text-red-700">Không tải đủ dữ liệu: {loadError}</p>}<div className="mx-auto max-w-7xl"><div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div><h1 className="text-2xl font-bold sm:text-3xl">Thống kê tài chính</h1><p className="text-slate-500">Xem theo tháng hoặc cả năm.</p></div><div className="flex gap-2"><select value={month} onChange={e=>setMonth(e.target.value==="all"?"all":Number(e.target.value))} className="rounded-xl border bg-white p-3"><option value="all">Cả năm</option>{Array.from({length:12},(_,i)=><option key={i} value={i+1}>Tháng {i+1}</option>)}</select><select value={year} onChange={e=>setYear(Number(e.target.value))} className="rounded-xl border bg-white p-3">{[year-2,year-1,year,year+1].map(y=><option key={y}>{y}</option>)}</select></div></div>
 <div className="mb-3"><SalaryModeControl mode={salaryMode} onChange={setSalaryMode}/></div>
 <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><Card onClick={()=>setDetail("Tổng giá trị job")} t="Tổng giá trị job" v={money(revenue)}/><Card onClick={()=>setDetail("Đã thu khách")} t="Đã thu khách" v={money(customerCollected)} tone="green"/><Card onClick={()=>setDetail("Khách còn nợ")} t="Khách còn nợ" v={money(customerDebt)} tone="red" note="Tiền khách chưa thanh toán cho BEEN MEDIA"/><Card onClick={()=>setDetail("Cần trả thợ")} t="Cần trả thợ" v={money(salaryDue)} tone="orange" note="Số dư cuối kỳ, gồm chuyển kỳ trước"/><Card onClick={()=>setDetail("Thu khác")} t="Thu khác" v={money(otherIncome)} tone="green"/><Card onClick={()=>setDetail("Chi phí hoạt động")} t="Chi phí hoạt động" v={money(operatingExpense)} tone="red" note="Thiết bị, xăng xe, quảng cáo, ăn uống... không gồm lương thợ"/><Card onClick={()=>setDetail("Đã trả/ứng thợ")} t="Đã trả/ứng thợ" v={money(salaryPaid)} tone="orange"/><Card onClick={()=>setDetail("Lợi nhuận dự kiến")} t="Lợi nhuận dự kiến" v={money(estimatedProfit)} tone={estimatedProfit>=0?"blue":"red"}/></div>
 <div className="mt-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm font-semibold text-slate-700">Dòng tiền thực trong kỳ</p><div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3"><button onClick={()=>setDetail("Tiền vào")} className="rounded-2xl bg-emerald-50 p-4 text-left"><p className="text-xs font-medium text-emerald-800">Tiền vào</p><p className="mt-1 text-lg font-bold text-emerald-700">{money(totalCashIn)}</p></button><button onClick={()=>setDetail("Tiền ra")} className="rounded-2xl bg-orange-50 p-4 text-left"><p className="text-xs font-medium text-orange-800">Tiền ra</p><p className="mt-1 text-lg font-bold text-orange-700">{money(totalCashOut)}</p></button><button onClick={()=>setDetail("Còn lại")} className="rounded-2xl bg-blue-50 p-4 text-left"><p className="text-xs font-medium text-blue-800">Còn lại</p><p className={`mt-1 text-lg font-bold ${netCash>=0?"text-blue-700":"text-red-700"}`}>{money(netCash)}</p></button></div></div>
 {month==="all"&&<div className="mt-5 overflow-x-auto rounded-3xl bg-white p-4 shadow"><table className="w-full min-w-[760px]"><thead><tr className="border-b bg-slate-50"><th className="p-3 text-left">Tháng</th><th className="p-3 text-right">Doanh thu</th><th className="p-3 text-right">Đã thu</th><th className="p-3 text-right">Còn nợ</th><th className="p-3 text-right">Chi phí hoạt động</th></tr></thead><tbody>{monthly.map(r=><tr key={r.m} className="border-b"><td className="p-3 font-bold">Tháng {r.m}</td><td className="p-3 text-right">{money(r.revenue)}</td><td className="p-3 text-right text-emerald-700">{money(r.collected)}</td><td className="p-3 text-right text-red-600">{money(r.debt)}</td><td className="p-3 text-right">{money(r.expense)}</td></tr>)}</tbody></table></div>}
 {detail&&<div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-3"><section role="dialog" aria-modal="true" aria-label={detail} className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-2xl bg-white p-5"><header className="flex justify-between border-b pb-3"><div><h2 className="text-xl font-bold">{detail}</h2><p className="text-sm text-slate-500">{month==='all'?'Cả năm '+year:`Tháng ${month}/${year}`} • Chỉ các khoản thuộc thống kê đã chọn</p></div><button aria-label="Đóng chi tiết" onClick={()=>setDetail(null)} className="rounded border px-3">✕</button></header>{(detail === "Tiền vào" || detail === "Đã thu khách" || detail === "Còn lại") && excludedInPeriod.length > 0 && <p className="my-2 text-sm text-slate-600">Đã loại {excludedInPeriod.length} dòng thu cũ trùng thông tin khỏi tổng ({money(excludedAmount)}).</p>}<div className="overflow-auto"><table className="w-full text-sm"><thead><tr className="text-left"><th className="p-3">Ngày</th><th>Nội dung</th><th className="text-right">Số tiền</th></tr></thead><tbody>{(details[detail]||[]).map((r,i)=><tr key={r.id+'-'+i} className="border-t"><td className="p-3 whitespace-nowrap">{r.date||'Trong kỳ'}</td><td className="p-2">{r.href?<Link className="text-blue-700 underline" href={r.href}>{r.label}</Link>:r.label}</td><td className="p-2 text-right font-bold">{money(r.amount)}</td></tr>)}</tbody></table>{!details[detail]?.length&&<p className="p-5 text-slate-500">Không có khoản nào.</p>}</div><footer className="flex justify-between border-t pt-3"><b>Tổng: {money((details[detail]||[]).reduce((s,r)=>s+r.amount,0))}</b><button onClick={()=>setDetail(null)} className="rounded border px-4 py-2">Đóng</button></footer></section></div>}
 </div></MainLayout>;
}
function Card({t,v,tone="",note="",onClick}:{t:string,v:string,tone?:string,note?:string,onClick:()=>void}){const c=tone==="green"?"text-emerald-700":tone==="red"?"text-red-600":tone==="orange"?"text-orange-600":tone==="blue"?"text-blue-700":"text-slate-900";return <button onClick={onClick} className="rounded-3xl bg-white p-4 text-left shadow-sm ring-1 ring-slate-100 hover:ring-blue-400 focus:ring-blue-500"><p className="text-xs text-slate-500">{t}</p><p className={`mt-2 text-lg font-bold ${c}`}>{v}</p>{note&&<p className="mt-1 text-[11px] leading-4 text-slate-400">{note}</p>}</button>}
