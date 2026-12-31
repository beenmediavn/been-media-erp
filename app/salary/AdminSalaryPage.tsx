"use client";

import { useEffect, useMemo, useState, useRef } from "react";
import MainLayout from "../components/layout/MainLayout";
import { fetchSalaryPosts } from "@/lib/fetch-salary-posts";
import { fetchAll } from "@/lib/fetch-all";
import { supabase } from "@/lib/supabase";
import MoneyInput from "../components/MoneyInput";
import { formatDateVN } from "@/lib/date-vn";
import { requireEditPin } from "@/lib/admin-pin";

import { salaryLedger, salarySummary, paymentAllocations, vnToday, type SalaryEntry, type SalaryMode, type SalaryTransaction } from "@/lib/salary-ledger";
import { getSession } from "@/lib/auth";
import { SalaryModeControl, SalaryTotals, SalaryTransactions, salaryModeLabel } from "../components/SalarySummary";
import { buildSalaryStatement } from "@/lib/salary-statement";
import SalaryLedgerDetail from "../components/SalaryLedgerDetail";

type SalaryFilter = "all" | "paid" | "unpaid" | "debt" | "advance";

const FILTERS: { key: SalaryFilter; label: string }[] = [
  { key: "all", label: "Mọi nhân sự" },
  { key: "paid", label: "Đã trả đủ" },
  { key: "unpaid", label: "Chưa trả" },
  { key: "debt", label: "Còn nợ lương" },
  { key: "advance", label: "Đã ứng" },
];

export default function AdminSalaryPage() {
  const [employees, setEmployees] = useState<any[]>([]);
  const [attendance, setAttendance] = useState<any[]>([]);
  const [attendanceError, setAttendanceError] = useState("Đang tải chấm công…");
  const [assignments, setAssignments] = useState<any[]>([]);
  const [postProductions, setPostProductions] = useState<any[]>([]);
  const [advances, setAdvances] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [adjustments, setAdjustments] = useState<any[]>([]);
  const [showPenalty, setShowPenalty] = useState(false);
  const [penaltyForm, setPenaltyForm] = useState<any>({
    employee_id: "",
    amount: 0,
    note: "",
    adjustment_date: vnToday(),
    adjustment_type: "penalty",
  });
  const [selectedSelection, setSelectedEmployee] = useState<any>(null);
  const [salaryMode,setSalaryMode]=useState<SalaryMode>("job");
  const [statementSelection, setStatementEmployee] = useState<any>(null);
  const [statementType, setStatementType] = useState<"ACCUMULATED" | "MONTHLY">("ACCUMULATED");
  const [statementMonth, setStatementMonth] = useState(vnToday().slice(0,7));
  const [isSendingStatement, setIsSendingStatement] = useState(false);
  const [copySuccess, setCopySuccess] = useState(false);

  const [filter, setFilter] = useState<SalaryFilter>("all");
  const [search, setSearch] = useState("");
  const [editingTxn, setEditingTxn] = useState<any>(null);

  const mutationLock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState("Đang tải dữ liệu lương…");
  const [month, setMonth] = useState<string>("ALL");

  const formatMoney = (n: number) => Number(n || 0).toLocaleString("vi-VN") + " đ";

  const loadData = async () => {
    const { data: emp, error: empError } = await fetchAll(supabase.from("employees").select("*").is("deleted_at", null).order("created_at", { ascending: false }));
    const { data: ass, error: assError } = await fetchAll(supabase
      .from("job_assignments")
      .select("*, jobs(id, customer_name, event_name, service, status, deleted_at), job_days(shooting_date,start_time,end_time)"));
    const { data: adv, error: advError } = await fetchAll(supabase.from("salary_advances").select("*").order("advance_date", { ascending: false }));
    const { data: pay, error: payError } = await fetchAll(supabase.from("salary_payments").select("*").order("payment_date", { ascending: false }));
    const { data: adj, error: adjError } = await fetchAll(supabase.from("salary_adjustments").select("*, jobs(event_name,customer_name)").order("adjustment_date", { ascending: false }));

    const {data:postData,error:postError}=await fetchSalaryPosts();
    const error=empError||assError||advError||payError||adjError||postError;
    if(error) {setLoadError("Không tải đủ dữ liệu lương: "+error.message);return;}
    setPostProductions(postData||[]);
    setLoadError("");
    setEmployees(emp || []);
    setAssignments(ass || []);
    setAdvances(adv || []);
    setPayments(pay || []);
    setAdjustments(adj || []);
    const result = await fetchAll(supabase.from("attendance_records").select("id,employee_id,assignment_id,job_id,job_day_id,check_in_at,check_out_at,check_in_customer_url,late_minutes,status"));
    setAttendance(result.data || []);
    setAttendanceError(result.error?.message || "");
  };

  useEffect(() => {
    loadData().catch((err)=>setLoadError("Không tải đủ dữ liệu: "+err.message));
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedEmployee(null);
        setStatementEmployee(null);
        setEditingTxn(null);
        setShowPenalty(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const allRows = useMemo(() => employees.map(emp => {
    const ledger=salaryLedger(emp.id,assignments,postProductions,adjustments,advances,payments);
    return {...emp,ledger,jobs:assignments.filter(a=>a.employee_id===emp.id&&a.jobs&&!a.jobs.deleted_at)};
  }),[employees,assignments,postProductions,adjustments,advances,payments]);
  const rows=useMemo(()=>allRows.map(emp=>{
    const prefix=month==='ALL'?'':month;
    const summary=salarySummary(emp.ledger,salaryMode,prefix);
    const inPeriod=(date:string)=>!prefix||String(date||'').startsWith(prefix);
    return {...emp,summary,baseSalary:summary.job+summary.post,assignedSalary:summary.job+summary.post+emp.ledger.upcoming.filter((a:any)=>inPeriod(a.job_days?.shooting_date)).reduce((s:number,a:any)=>s+Number(a.salary_amount||0),0),
      adjustmentTotal:summary.bonus-summary.penalty,totalSalary:summary.earned,totalAdvance:summary.advanced,totalPaid:summary.paid,remain:summary.remaining,overpaid:summary.overpaid,completedJobs:summary.entries.filter(e=>e.kind==='job'),jobs:emp.jobs.filter((a:any)=>inPeriod(a.job_days?.shooting_date))};
  }),[allRows,month,salaryMode]);
  const selectedEmployee=selectedSelection?allRows.find(e=>e.id===selectedSelection.id):null;
  const selectedSummary=selectedEmployee?salarySummary(selectedEmployee.ledger,salaryMode,month==='ALL'?'':month):null;

  const filteredRows = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return rows.filter((emp) => {
      const statusMatch =
        filter === "all" ||
        (filter === "paid" && emp.summary.balance===0 && (emp.totalSalary>0||emp.totalPaid>0||emp.summary.opening!==0)) ||
        (filter === "unpaid" && emp.remain>0 && emp.totalPaid<=0 && emp.totalAdvance<=0) ||
        (filter === "debt" && emp.remain > 0) ||
        (filter === "advance" && emp.totalAdvance > 0);
      const text = [emp.full_name, emp.phone, emp.role, emp.username].join(" ").toLowerCase();
      return statusMatch && (!keyword || text.includes(keyword));
    });
  }, [rows, filter, search]);

  const totalAssignedSalary = rows.reduce((s, r) => s + r.assignedSalary, 0);
  const totalCompletedSalary = rows.reduce((s, r) => s + r.baseSalary, 0);
  const totalAdvance = rows.reduce((s, r) => s + r.totalAdvance, 0);
  const totalPaid = rows.reduce((s, r) => s + r.totalPaid, 0);
  const totalRemain = rows.reduce((s, r) => s + r.remain, 0);
  const debtRows = rows.filter((r) => r.remain > 0).sort((a, b) => b.remain - a.remain);

  const actor=()=>getSession()?.full_name||"Admin (không rõ tên)";
  const addAdvance = async (employeeId: string) => {
    if(mutationLock.current||loadError) return;
    const raw=prompt("Nhập số tiền ứng (VNĐ):");
    if(raw===null)return;
    const amount=Number(raw);
    if(!Number.isSafeInteger(amount)||amount<=0)return alert("Số tiền không hợp lệ.");
    const note=prompt("Ghi rõ nội dung ứng lương:","Ứng lương");
    if(!note?.trim())return;
    mutationLock.current=true;setBusy(true);
    try {
      const {error}=await supabase.rpc("record_salary_advance_clear",{p_employee_id:employeeId,p_amount:amount,p_note:note.trim(),p_actor:actor(),p_request_id:crypto.randomUUID()});
      if(error)throw error;await loadData();
    }catch(e:any){alert("Chưa xác nhận ứng lương: "+e.message+" • Hãy tải lại và kiểm tra lịch sử trước khi thử lại.");}
    finally{mutationLock.current=false;setBusy(false);}
  };

  const savePayment=async(employeeId:string,targets?:SalaryEntry[])=>{
    if(mutationLock.current||loadError)return;
    const emp=allRows.find(e=>e.id===employeeId);if(!emp)return;
    const summary=salarySummary(emp.ledger,salaryMode);
    const max=Math.min(summary.remaining,targets?targets.reduce((s,e)=>s+e.remaining,0):summary.remaining);
    if(max<=0)return alert("Không còn số dư phải trả theo chế độ đang chọn. Không tự thanh toán lại Job đã được trả chung.");
    const description=targets?"Thanh toán đích danh Job đang chọn":"Thanh toán lương chung cộng dồn (không tự gắn vào Job)";
    const raw=prompt(description+" — "+salaryModeLabel(salaryMode)+"\nSố tiền tối đa hiện tại: "+formatMoney(max),String(max));
    if(raw===null)return;
    const amount=Number(raw);
    if(!Number.isSafeInteger(amount)||amount<=0||amount>max)return alert("Nhập số tiền hợp lệ, không vượt số dư hiện tại.");
    const note=prompt("Ghi chú / nội dung chuyển khoản:",targets?targets.map(e=>e.date+" "+e.title+" ("+e.role+")").join("; "):"Thanh toán lương chung");
    if(!note?.trim())return;
    const allBalance=emp.ledger.all.remaining;
    if(salaryMode==='job'&&amount>allBalance&&!confirm("Lưu ý: số tiền này vượt khoản còn phải trả khi tính Tất cả ("+formatMoney(allBalance)+"). Anh/chị đang chủ động trả theo Chỉ lương Job, chưa khấu trừ các khoản phạt. Vẫn tiếp tục?"))return;
    if(!confirm(description+"\n"+salaryModeLabel(salaryMode)+"\n"+formatMoney(amount)+"\nXác nhận ghi nhận tiền đã trả thực tế?"))return;
    mutationLock.current=true;setBusy(true);
    try{
      const allocations=targets?paymentAllocations(targets,amount):[];
      const {error}=await supabase.rpc("pay_salary_clear",{p_employee_id:employeeId,p_amount:amount,p_note:note.trim(),p_mode:salaryMode,p_allocations:allocations,p_request_id:crypto.randomUUID(),p_expected_paid:emp.ledger.jobOnly.paid,p_expected_balance:summary.balance,p_actor:actor()});
      if(error)throw error;
      await loadData();
    }catch(e:any){alert("Chưa xác nhận thanh toán: "+e.message+". Hãy tải lại và kiểm tra lịch sử trước khi thử lại. Cần chạy UPDATE_SALARY_CLEAR_2026_12_31.sql nếu chưa cập nhật.");}
    finally{mutationLock.current=false;setBusy(false);}
  };
  const payEntries=(employeeId:string,targets:SalaryEntry[])=>savePayment(employeeId,targets);
  const addPayment=(employeeId:string,_maxAmount?:number)=>savePayment(employeeId);

  const openTxnEdit=async(t:SalaryTransaction)=>{
    if(mutationLock.current||loadError||!(await requireEditPin("sửa giao dịch lương")))return;
    setEditingTxn({type:t.kind,...t.raw,negative:Number(t.raw.amount)<0});
  };
  const saveTxnEdit=async()=>{
    if(!editingTxn||mutationLock.current)return;
    const type=editingTxn.type;
    const amount=Number(editingTxn.amount);
    const date=editingTxn[type==="advance"?"advance_date":type==="payment"?"payment_date":"adjustment_date"];
    if(!Number.isSafeInteger(amount)||!amount||(type!=="adjustment"&&amount<0)||!date||date>vnToday()||!String(editingTxn.note||"").trim())return alert("Cần nhập số tiền, ngày hợp lệ (không ở tương lai) và lý do.");
    mutationLock.current=true;setBusy(true);
    try{
      const {error}=await supabase.rpc("edit_salary_transaction_clear",{p_kind:type,p_id:editingTxn.id,p_amount:amount,p_date:date,p_note:editingTxn.note.trim(),p_actor:actor()});
      if(error)throw error;
      setEditingTxn(null);await loadData();
    }catch(e:any){alert("Không sửa được giao dịch: "+e.message);}
    finally{mutationLock.current=false;setBusy(false);}
  };
  const deleteTxn=async(t:SalaryTransaction)=>{
    if(mutationLock.current||loadError||!(await requireEditPin("xóa giao dịch lương")))return;
    if(!confirm("Xóa "+t.label+" "+formatMoney(Math.abs(t.amount))+"? Số dư sẽ tính lại. Chỉ xóa khi giao dịch bị ghi sai."))return;
    mutationLock.current=true;setBusy(true);
    try{
      const {error}=await supabase.rpc("delete_salary_transaction_clear",{p_kind:t.kind,p_id:t.id});
      if(error)throw error;await loadData();
    }catch(e:any){alert("Không xóa được giao dịch: "+e.message);}
    finally{mutationLock.current=false;setBusy(false);}
  };

  const openPenalty = (employeeId: string) => {
    setPenaltyForm({ employee_id: employeeId, amount: 0, note: "", adjustment_date: vnToday(), adjustment_type: "penalty" });
    setShowPenalty(true);
  };
  const openBonus = (employeeId: string) => {
    setPenaltyForm({ employee_id: employeeId, amount: 0, note: "", adjustment_date: vnToday(), adjustment_type: "bonus" });
    setShowPenalty(true);
  };
  const openAdjustment = (employeeId: string) => {
    const isBonus = confirm("Nhấn 'OK' để Thêm Thưởng, nhấn 'Cancel/Hủy' để Khấu trừ/Phạt:");
    if (isBonus) {
      openBonus(employeeId);
    } else {
      openPenalty(employeeId);
    }
  };

  const savePenalty = async () => {
    if (mutationLock.current) return;
    if (!penaltyForm.employee_id) return alert("Chưa chọn nhân sự");
    const amount = Math.abs(Number(penaltyForm.amount || 0));
    if (!Number.isSafeInteger(amount)||!amount||!penaltyForm.adjustment_date||penaltyForm.adjustment_date>vnToday()) return alert(penaltyForm.adjustment_type === "bonus" ? "Nhập số tiền thưởng" : "Nhập số tiền khấu trừ");
    if (!String(penaltyForm.note || "").trim()) return alert(penaltyForm.adjustment_type === "bonus" ? "Nhập nội dung thưởng" : "Nhập nội dung vi phạm");
    mutationLock.current=true;setBusy(true);
    try {
      const {error}=await supabase.rpc("record_salary_adjustment_clear",{p_employee_id:penaltyForm.employee_id,p_date:penaltyForm.adjustment_date,p_type:penaltyForm.adjustment_type,p_amount:penaltyForm.adjustment_type==="bonus"?amount:-amount,p_note:penaltyForm.note.trim(),p_actor:actor(),p_request_id:crypto.randomUUID()});
      if(error)throw error;
      setShowPenalty(false);await loadData();
    }catch(e:any){alert("Chưa xác nhận phát sinh: "+e.message+". Hãy kiểm tra lịch sử trước khi thử lại.");}
    finally {mutationLock.current=false;setBusy(false);}
  };

  const statementEmployee=allRows.find(e=>e.id===statementSelection?.id);
  const statement=statementEmployee?buildSalaryStatement(statementEmployee,statementEmployee.ledger,salaryMode,statementType==='MONTHLY'?statementMonth:''):null;
  const handleCopyStatementText=async()=>{
    if(!statement||loadError)return;
    try{await navigator.clipboard.writeText(statement.text);setCopySuccess(true);setTimeout(()=>setCopySuccess(false),2500);}
    catch{alert("Không sao chép được. Hãy thử lại.");}
  };

  const handleConfirmSendStatement = async () => {
    if (!statementEmployee || !statement || isSendingStatement || loadError) return;
    const user=getSession();if(!user||user.role!=='admin')return alert("Chỉ Admin được gửi sao kê.");
    setIsSendingStatement(true);
    try{
      const {error}=await supabase.rpc("send_salary_statement_clear",{p_actor_id:user.id,p_actor_name:user.full_name,p_employee_id:statementEmployee.id,p_content:statement.text});
      if(error)throw error;
      alert("Đã gửi và lưu bản sao kê trong cuộc trò chuyện riêng với "+statementEmployee.full_name);
      setStatementEmployee(null);
    }catch(e:any){alert("Không xác nhận được gửi sao kê: "+e.message);}
    finally{setIsSendingStatement(false);}
  };

  return (
    <MainLayout>
      {loadError&&<p role="alert" className="rounded bg-red-50 p-4 text-red-700">{loadError}</p>}
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold">Lương nhân sự</h1>
          <p className="text-gray-500">Tiền công gốc, các khoản phát sinh và số dư cộng dồn</p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="rounded-xl border bg-white p-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            placeholder="Tìm nhân sự, SĐT..."
          />
          <div className="flex items-center gap-2">
            <select
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="border rounded-xl p-3 bg-white text-sm font-semibold text-slate-700 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="ALL">Tất cả thời gian (Cộng dồn nợ)</option>
              {Array.from(new Set([vnToday().slice(0,7),...assignments.map(a=>a.job_days?.shooting_date?.slice(0,7)),...payments.map(p=>p.payment_date?.slice(0,7)),...advances.map(a=>a.advance_date?.slice(0,7)),...adjustments.map(a=>a.adjustment_date?.slice(0,7)),...postProductions.map(p=>p.completed_at?.slice(0,7))])).filter(Boolean).sort().reverse().map(m=><option key={m} value={m}>Tháng {m}</option>)}
            </select>
          </div>
        </div>
      </div>

      <div className="mb-4"><SalaryModeControl mode={salaryMode} onChange={setSalaryMode}/></div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6 mb-5">
        <div className="bg-white rounded-xl p-4 shadow">
          <p className="text-gray-500 text-xs">Nhân sự</p>
          <p className="text-2xl font-bold">{employees.length}</p>
        </div>
        <div className="bg-white rounded-xl p-4 shadow">
          <p className="text-gray-500 text-xs">Tổng lương đã phân công</p>
          <p className="text-xl font-bold">{formatMoney(totalAssignedSalary)}</p>
        </div>
        <div className="bg-white rounded-xl p-4 shadow">
          <p className="text-gray-500 text-xs">Lương Job đã xong</p>
          <p className="text-xl font-bold text-emerald-600">{formatMoney(totalCompletedSalary)}</p>
        </div>
        <div className="bg-white rounded-xl p-4 shadow">
          <p className="text-gray-500 text-xs">Đã ứng</p>
          <p className="text-xl font-bold text-orange-600">{formatMoney(totalAdvance)}</p>
        </div>
        <div className="bg-white rounded-xl p-4 shadow">
          <p className="text-gray-500 text-xs">Đã trả</p>
          <p className="text-xl font-bold text-green-600">{formatMoney(totalPaid)}</p>
        </div>
        <div className="bg-white rounded-xl p-4 shadow col-span-2 lg:col-span-1 border-rose-200 bg-rose-50/20">
          <p className="text-rose-600 text-xs font-semibold">{month==="ALL"?"Còn phải trả cộng dồn":"Còn phải trả cuối kỳ"}</p>
          <p className="text-xl font-bold text-red-600">{formatMoney(totalRemain)}</p>
        </div>
      </div>

      {month!=="ALL"&&<p className="mb-3 text-xs text-slate-600">Số dư cuối tháng gồm số dư chuyển kỳ trước. Nút Trả chung luôn ghi giao dịch hôm nay vào số dư cộng dồn hiện tại.</p>}
      <div className="mb-5 flex flex-wrap gap-2">
        {FILTERS.map((item) => (
          <button
            key={item.key}
            onClick={() => setFilter(item.key)}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition-all ${
              filter === item.key ? "bg-blue-600 text-white shadow-sm" : "bg-white text-slate-700 border hover:bg-slate-50"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {debtRows.length > 0 && (
        <div className="mb-6 rounded-2xl bg-red-50 p-4 shadow-sm border border-red-100">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-bold text-red-700">Danh sách còn nợ lương ({debtRows.length} người)</h2>
            <span className="text-xs text-red-500 font-medium">Bấm vào thẻ thợ để mở nhanh menu trả lương, ứng lương, thưởng/phạt</span>
          </div>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {debtRows.slice(0, 9).map((emp) => (
              <div
                key={emp.id}
                onClick={() => setSelectedEmployee(emp)}
                className="group relative cursor-pointer rounded-xl bg-white p-3.5 border border-red-200/70 shadow-sm transition-all hover:border-blue-500 hover:shadow-md flex flex-col justify-between"
              >
                <div>
                  <div className="flex justify-between items-start">
                    <div>
                      <p className="font-bold text-slate-800 group-hover:text-blue-600 transition-colors flex items-center gap-1.5">
                        {emp.full_name}
                        <span className="text-[10px] text-blue-500 opacity-0 group-hover:opacity-100 transition-opacity">⚡ Chi tiết</span>
                      </p>
                      <p className="text-xs text-slate-500">{emp.role}</p>
                    </div>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-rose-50 text-rose-600 font-semibold border border-rose-200">
                      {month==="ALL"?"Cộng dồn":"Cuối kỳ"}
                    </span>
                  </div>
                  <p className="mt-2 text-red-600 font-black text-lg">Còn nợ: {formatMoney(emp.remain)}</p>
                  {emp.totalAdvance > 0 && (
                    <p className="text-xs text-amber-600 font-medium">Đã ứng: {formatMoney(emp.totalAdvance)}</p>
                  )}
                </div>

                <div className="mt-3 flex gap-2 pt-2 border-t border-slate-100" onClick={(e) => e.stopPropagation()}>
                  <button
                    onClick={() => {
                      setStatementEmployee(emp);
                      setStatementType("ACCUMULATED");
                    }}
                    className="flex-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 shadow-sm transition-colors"
                  >
                    Sao kê lương
                  </button>
                  <button
                    disabled={busy||!!loadError} onClick={() => addPayment(emp.id, emp.remain)}
                    className="rounded-lg bg-green-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-green-700 shadow-sm transition-colors"
                  >
                    Trả chung
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl shadow p-4 sm:p-6">
        <div className="hidden overflow-x-auto lg:block">
          <table className="w-full min-w-[1000px] text-xs">
            <thead>
              <tr className="border-b bg-gray-50 text-slate-600 uppercase">
                <th className="text-left p-3">Nhân sự</th>
                <th className="text-left p-3">Vai trò</th>
                <th className="text-center p-3">Job xong</th>
                <th className="text-right p-3">Lương Job + Hậu kỳ</th>
                <th className="text-right p-3">Thưởng / phạt riêng</th>
                <th className="text-right p-3">Lương theo chế độ</th>
                <th className="text-right p-3">Đã ứng</th>
                <th className="text-right p-3">Đã thanh toán</th>
                {month!=="ALL"&&<th className="text-right p-3">Dư đầu kỳ</th>}<th className="text-right p-3">Số dư phải trả</th>
                <th className="text-center p-3">Trạng thái</th>
                <th className="text-center p-3">Thao tác</th>
              </tr>
            </thead>

            <tbody>
              {filteredRows.map((emp) => {
                let statusBadge = null;
                if (emp.jobs.length === 0 && emp.totalSalary === 0 && emp.totalAdvance === 0 && emp.summary.balance===0) {
                  statusBadge = <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium">Không phát sinh lương</span>;
                } else if (emp.overpaid > 0) {
                  statusBadge = <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-semibold">Dư âm {formatMoney(emp.overpaid)}</span>;
                } else if (emp.remain > 0) {
                  statusBadge = <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-semibold">Còn nợ lương</span>;
                } else if (emp.totalSalary > 0) {
                  statusBadge = <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-semibold">Đã thanh toán đủ</span>;
                } else {
                  statusBadge = <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium">Không phát sinh lương</span>;
                }

                return (
                  <tr key={emp.id} className="border-b hover:bg-slate-50/75">
                    <td
                      onClick={() => setSelectedEmployee(emp)}
                      className="p-3 font-bold text-slate-800 cursor-pointer hover:text-blue-600 transition-colors"
                      title="Bấm để xem & thực hiện thanh toán, ứng lương, thưởng/phạt"
                    >
                      {emp.full_name}
                    </td>
                    <td className="p-3 text-slate-500">{emp.role}</td>
                    <td className="p-3 text-center">{emp.completedJobs.length}</td>
                    <td className="p-3 text-right font-bold">{formatMoney(emp.baseSalary)}</td>
                    <td className={`p-3 text-right font-semibold ${emp.adjustmentTotal < 0 ? "text-red-600" : "text-emerald-700"}`}>
                      <span className="block text-emerald-700">+{formatMoney(emp.summary.bonus)}</span><span className="block text-red-600">−{formatMoney(emp.summary.penalty)}</span>{salaryMode==="job"&&<span className="block text-[10px] text-slate-500">Chưa tính</span>}
                    </td>
                    <td className="p-3 text-right font-bold">{formatMoney(emp.totalSalary)}</td>
                    <td className="p-3 text-right text-orange-600 font-medium">{emp.totalAdvance > 0 ? "-" + formatMoney(emp.totalAdvance) : "0 đ"}</td>
                    <td className="p-3 text-right text-green-600 font-medium">{formatMoney(emp.totalPaid)}</td>
                    {month!=="ALL"&&<td className="p-3 text-right">{formatMoney(emp.summary.opening)}</td>}
                    <td className="p-3 text-right font-black text-sm">
                      {emp.remain > 0 ? <span className="text-red-600">{formatMoney(emp.remain)}</span> : <span className="text-slate-600">0 đ</span>}
                    </td>
                    <td className="p-3 text-center">{statusBadge}</td>
                    <td className="p-3 text-center space-x-1.5 whitespace-nowrap">
                      <button
                        onClick={() => {
                          setStatementEmployee(emp);
                          setStatementType("ACCUMULATED");
                        }}
                        className="bg-blue-600 text-white px-2.5 py-1 rounded font-semibold hover:bg-blue-700"
                      >
                        Sao kê
                      </button>
                      <button onClick={() => setSelectedEmployee(emp)} className="bg-slate-100 text-slate-700 px-2.5 py-1 rounded border hover:bg-slate-200">
                        Chi tiết
                      </button>
                      <button disabled={busy||!!loadError} onClick={() => addAdvance(emp.id)} className="bg-amber-500 text-white px-2.5 py-1 rounded hover:bg-amber-600">
                        Ứng
                      </button>
                      <button disabled={busy||!!loadError} onClick={() => addPayment(emp.id, emp.remain)} className="bg-green-600 text-white px-2.5 py-1 rounded hover:bg-green-700">
                        Trả chung
                      </button>
                      <button onClick={() => openBonus(emp.id)} className="bg-emerald-600 text-white px-2.5 py-1 rounded hover:bg-emerald-700">
                        Thưởng
                      </button>
                      <button onClick={() => openPenalty(emp.id)} className="bg-rose-600 text-white px-2.5 py-1 rounded hover:bg-rose-700">
                        Phạt
                      </button>
                    </td>
                  </tr>
                );
              })}
              {filteredRows.length === 0 && (
                <tr>
                  <td className="p-4 text-center text-gray-500" colSpan={month==="ALL"?11:12}>
                    Không có nhân sự phù hợp bộ lọc.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="space-y-3 lg:hidden">
          {filteredRows.map((emp) => (
            <div key={emp.id} className="rounded-2xl border p-4 text-xs">
              <div
                onClick={() => setSelectedEmployee(emp)}
                className="flex items-start justify-between gap-3 cursor-pointer"
              >
                <div>
                  <p className="font-bold text-sm text-slate-800">{emp.full_name}</p>
                  <p className="text-slate-500">{emp.role} • {emp.completedJobs.length} job đã xong</p>
                </div>
                <p className={`font-bold text-sm ${emp.remain > 0 ? "text-red-600" : "text-green-600"}`}>
                  {emp.remain > 0 ? formatMoney(emp.remain) : "0 đ"}
                </p>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 border-t pt-2">
                <p>Lương Job: <b>{formatMoney(emp.baseSalary)}</b></p>
                <p>Thưởng: <b className="text-emerald-700">{formatMoney(emp.summary.bonus)}</b> · Phạt: <b className="text-red-600">{formatMoney(emp.summary.penalty)}</b> {salaryMode==="job"&&"(chưa tính)"}</p>
                {month!=="ALL"&&<p>Dư đầu kỳ: <b>{formatMoney(emp.summary.opening)}</b></p>}
                <p>Đã ứng: <b className="text-orange-600">{formatMoney(emp.totalAdvance)}</b></p>
                <p>Đã trả: <b className="text-green-600">{formatMoney(emp.totalPaid)}</b></p>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5 pt-2 border-t">
                <button
                  onClick={() => {
                    setStatementEmployee(emp);
                    setStatementType("ACCUMULATED");
                  }}
                  className="flex-1 rounded-lg bg-blue-600 p-2 text-white font-semibold"
                >
                  Sao kê
                </button>
                <button onClick={() => setSelectedEmployee(emp)} className="rounded-lg bg-slate-100 p-2 text-slate-700 border">
                  Thao tác
                </button>
                <button disabled={busy||!!loadError} onClick={() => addAdvance(emp.id)} className="rounded-lg bg-amber-500 p-2 text-white">
                  Ứng
                </button>
                <button disabled={busy||!!loadError} onClick={() => addPayment(emp.id, emp.remain)} className="rounded-lg bg-green-600 p-2 text-white">
                  Trả lương
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {selectedEmployee && selectedSummary && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-2 sm:p-4">
          <div className="bg-white rounded-2xl shadow-2xl p-5 sm:p-6 w-full max-w-4xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b">
              <div>
                <h2 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2">
                  <span>{selectedEmployee.full_name}</span>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-600 border border-blue-200">
                    {selectedEmployee.role}
                  </span>
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Mã NV: {selectedEmployee.id.slice(0, 8)} • {month === "ALL" ? "Toàn bộ thời gian (Cộng dồn nợ)" : `Tháng ${month}`}
                </p>
              </div>
              <button
                onClick={() => setSelectedEmployee(null)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                title="Đóng (Esc)"
              >
                ✕
              </button>
            </div>

            <div className="my-4 p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">⚡ Thao tác tài chính nhanh:</span>
                <span className="text-xs font-semibold text-red-600">
                  Còn nợ cộng dồn: <b>{formatMoney(salarySummary(selectedEmployee.ledger,salaryMode).remaining)}</b>
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
                <button
                  disabled={busy||!!loadError} onClick={() => addPayment(selectedEmployee.id)}
                  className="bg-green-600 hover:bg-green-700 text-white font-bold py-2 px-3 rounded-lg text-xs shadow-sm flex items-center justify-center gap-1 transition-all"
                >
                  💵 Trả chung
                </button>
                <button
                  disabled={busy||!!loadError} onClick={() => addAdvance(selectedEmployee.id)}
                  className="bg-amber-500 hover:bg-amber-600 text-white font-bold py-2 px-3 rounded-lg text-xs shadow-sm flex items-center justify-center gap-1 transition-all"
                >
                  💳 Ứng lương
                </button>
                <button
                  onClick={() => openBonus(selectedEmployee.id)}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2 px-3 rounded-lg text-xs shadow-sm flex items-center justify-center gap-1 transition-all"
                >
                  🎁 Thưởng
                </button>
                <button
                  onClick={() => openPenalty(selectedEmployee.id)}
                  className="bg-rose-600 hover:bg-rose-700 text-white font-bold py-2 px-3 rounded-lg text-xs shadow-sm flex items-center justify-center gap-1 transition-all"
                >
                  ⚠️ Phạt trừ
                </button>
                <button
                  onClick={() => openAdjustment(selectedEmployee.id)}
                  className="bg-purple-600 hover:bg-purple-700 text-white font-bold py-2 px-3 rounded-lg text-xs shadow-sm flex items-center justify-center gap-1 transition-all"
                >
                  ➕ Phát sinh
                </button>
                <button
                  onClick={() => {
                    setStatementEmployee(selectedEmployee);
                    setStatementType("ACCUMULATED");
                  }}
                  className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-3 rounded-lg text-xs shadow-sm flex items-center justify-center gap-1 transition-all"
                >
                  📄 Sao kê
                </button>
              </div>
            </div>

            <div className="overflow-auto flex-1 space-y-3 border rounded-xl p-3">
              <SalaryModeControl mode={salaryMode} onChange={setSalaryMode}/>
              <SalaryLedgerDetail key={selectedEmployee.id+month} ledger={selectedEmployee.ledger} employeeId={selectedEmployee.id} adjustments={adjustments} assignments={assignments} attendance={attendance} attendanceError={attendanceError || loadError} mode={salaryMode} initialPeriod={month==='ALL'?'':month} busy={busy||!!loadError} onPay={targets=>payEntries(selectedEmployee.id,targets)} onEdit={openTxnEdit} onDelete={deleteTxn}/>
            </div>

            <div className="flex justify-end pt-3 mt-3 border-t">
              <button
                onClick={() => setSelectedEmployee(null)}
                className="border px-5 py-2 rounded-xl text-slate-700 font-semibold text-xs hover:bg-slate-50 transition-colors"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {statementEmployee && statement && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2 sm:p-4 backdrop-blur-sm overflow-y-auto">
          <div className="relative w-full max-w-4xl bg-white rounded-2xl shadow-2xl flex flex-col max-h-[92vh]">
            <div className="sticky top-0 z-20 flex items-center justify-between bg-white px-5 sm:px-6 py-4 border-b rounded-t-2xl">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-800">
                  Sao kê lương: {statementEmployee.full_name}
                </h3>
                <p className="text-xs text-slate-500">{statementEmployee.role} • Mã NV: {statementEmployee.id.slice(0, 8)}</p>
              </div>
              <button
                onClick={() => setStatementEmployee(null)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                title="Đóng (Esc)"
              >
                ✕
              </button>
            </div>

            <div className="p-4 sm:p-6 overflow-y-auto space-y-5 text-xs text-slate-700 flex-1">
              <div className="bg-slate-50 p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-4">
                  <label className="flex items-center gap-2 cursor-pointer font-semibold">
                    <input
                      type="radio"
                      name="stType"
                      checked={statementType === "ACCUMULATED"}
                      onChange={() => setStatementType("ACCUMULATED")}
                    />
                    Cộng dồn toàn bộ nợ tồn đến nay
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer font-semibold">
                    <input
                      type="radio"
                      name="stType"
                      checked={statementType === "MONTHLY"}
                      onChange={() => setStatementType("MONTHLY")}
                    />
                    Theo tháng
                  </label>
                </div>
                {statementType === "MONTHLY" && (
                  <input
                    max={vnToday().slice(0,7)}
                    type="month"
                    value={statementMonth}
                    onChange={(e) => {if(e.target.value)setStatementMonth(e.target.value);}}
                    className="border rounded px-2.5 py-1 text-xs bg-white font-semibold"
                  />
                )}
              </div>

              <SalaryModeControl mode={salaryMode} onChange={setSalaryMode}/>
              <SalaryTotals summary={statement.summary}/>
              <div>
                <h4 className="mb-2 text-sm font-bold">1. Công gốc Job / hậu kỳ</h4>
                <p className="mb-2 text-xs text-slate-500">Cột thanh toán đích danh là trạng thái đến hiện tại, không tự phân bổ tiền trả chung hoặc tiền phạt vào Job.</p>
                <div className="overflow-x-auto rounded-xl border"><table className="w-full min-w-[580px] text-left"><thead className="bg-slate-100"><tr><th className="p-2">Ngày</th><th>Job / vai trò</th><th>Tiền công gốc</th><th>Đã trả đích danh</th><th>Chưa trả đích danh</th></tr></thead><tbody className="divide-y">{statement.summary.entries.map(e=><tr key={e.key}><td className="p-2">{formatDateVN(e.date)}</td><td>{e.title} • {e.role}</td><td>{formatMoney(e.amount)}</td><td>{formatMoney(e.paid)}</td><td>{formatMoney(e.remaining)}</td></tr>)}</tbody></table>{!statement.summary.entries.length&&<p className="p-3">Không có công trong kỳ.</p>}</div>
              </div>
              <div><h4 className="mb-2 text-sm font-bold">2. Các khoản thưởng / phạt riêng</h4><SalaryTransactions transactions={statement.summary.transactions.filter(t=>t.kind==='adjustment')} mode={salaryMode} entries={statementEmployee.ledger.entries}/></div>
              <div><h4 className="mb-2 text-sm font-bold">3. Các khoản đã ứng / thanh toán</h4><SalaryTransactions transactions={statement.summary.transactions.filter(t=>t.kind!=='adjustment')} mode={salaryMode} entries={statementEmployee.ledger.entries}/></div>
            </div>

            <div className="sticky bottom-0 bg-white px-4 sm:px-6 py-3 border-t rounded-b-2xl flex flex-wrap items-center justify-between gap-2.5 shadow-md">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={handleCopyStatementText}
                  className={`px-3.5 py-2 rounded-lg font-semibold text-xs border flex items-center gap-1.5 transition-all ${
                    copySuccess
                      ? "bg-emerald-50 border-emerald-500 text-emerald-700"
                      : "bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100"
                  }`}
                  title="Sao chép nội dung gửi qua Zalo / Facebook"
                >
                  <span>{copySuccess ? "✓ Đã sao chép vào bộ nhớ tạm!" : "📋 Sao chép (Zalo/FB)"}</span>
                </button>

              </div>

              <div className="flex items-center gap-2">
                <button onClick={() => setStatementEmployee(null)} className="px-4 py-2 border rounded-lg text-slate-700 font-semibold text-xs hover:bg-slate-50">
                  Đóng
                </button>
                <button
                  disabled={isSendingStatement||!!loadError}
                  onClick={handleConfirmSendStatement}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold text-xs shadow disabled:opacity-50"
                >
                  {isSendingStatement ? "Đang gửi..." : "Gửi sao kê vào chat riêng"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {editingTxn && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6">
            <h2 className="text-xl font-bold">Sửa {editingTxn.type === "adjustment" ? "thưởng / phạt" : editingTxn.type === "advance" ? "khoản ứng" : "thanh toán lương"}</h2>
            <div className="mt-4 space-y-3">
              <label className="block text-sm font-medium">
                Số tiền
                <MoneyInput disabled={editingTxn.type==="payment"&&!!editingTxn.allocations?.length} className="mt-1 w-full rounded-xl border p-3" value={Math.abs(editingTxn.amount || 0)} onChange={(v) => setEditingTxn({ ...editingTxn, amount: editingTxn.negative?-v:v })} />
              </label>
              {editingTxn.type==="payment"&&!!editingTxn.allocations?.length&&<p className="text-xs text-slate-500">Đã gắn với Job. Chỉ sửa ngày và ghi chú; muốn đổi số tiền hãy xóa giao dịch sai rồi thanh toán lại.</p>}
              <label className="block text-sm font-medium">
                Ngày
                <input
                  type="date"
                  className="mt-1 w-full rounded-xl border p-3"
                  value={editingTxn.type === "adjustment" ? editingTxn.adjustment_date : editingTxn.type === "advance" ? editingTxn.advance_date : editingTxn.payment_date}
                  onChange={(e) => setEditingTxn({ ...editingTxn, [editingTxn.type === "adjustment" ? "adjustment_date" : editingTxn.type === "advance" ? "advance_date" : "payment_date"]: e.target.value })}
                />
              </label>
              <label className="block text-sm font-medium">
                Ghi chú
                <input className="mt-1 w-full rounded-xl border p-3" value={editingTxn.note || ""} onChange={(e) => setEditingTxn({ ...editingTxn, note: e.target.value })} />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setEditingTxn(null)} className="rounded-xl border px-4 py-2">
                Hủy
              </button>
              <button disabled={busy} onClick={saveTxnEdit} className="rounded-xl bg-blue-600 px-4 py-2 text-white">
                Cập nhật
              </button>
            </div>
          </div>
        </div>
      )}

      {showPenalty && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5">
            <h2 className="text-xl font-bold">{penaltyForm.adjustment_type === "bonus" ? "Thưởng nhân sự" : "Trừ lương do vi phạm"}</h2>
            <p className="mt-1 text-sm text-slate-500">
              {penaltyForm.adjustment_type === "bonus" ? "Khoản thưởng ghi riêng, chỉ tính vào tổng khi chọn Tất cả." : "Khoản phạt ghi riêng, chỉ tính vào tổng khi chọn Tất cả. Không giảm tiền công từng Job."}
            </p>
            <div className="mt-4 space-y-3">
              <label className="block text-sm font-medium">
                Nhân sự
                <select className="mt-1 w-full rounded-xl border p-3" value={penaltyForm.employee_id} onChange={(e) => setPenaltyForm({ ...penaltyForm, employee_id: e.target.value })}>
                  <option value="">Chọn nhân sự</option>
                  {employees.map((e: any) => (
                    <option key={e.id} value={e.id}>{e.full_name}</option>
                  ))}
                </select>
              </label>
              <label className="block text-sm font-medium">
                {penaltyForm.adjustment_type === "bonus" ? "Số tiền thưởng" : "Số tiền trừ"}
                <MoneyInput className="mt-1 w-full rounded-xl border p-3" value={penaltyForm.amount || 0} onChange={(v) => setPenaltyForm({ ...penaltyForm, amount: v })} />
              </label>
              <label className="block text-sm font-medium">
                Ngày
                <input type="date" className="mt-1 w-full rounded-xl border p-3" value={penaltyForm.adjustment_date} onChange={(e) => setPenaltyForm({ ...penaltyForm, adjustment_date: e.target.value })} />
              </label>
              <label className="block text-sm font-medium">
                {penaltyForm.adjustment_type === "bonus" ? "Nội dung thưởng" : "Nội dung vi phạm"}
                <textarea
                  rows={3}
                  className="mt-1 w-full rounded-xl border p-3"
                  value={penaltyForm.note}
                  onChange={(e) => setPenaltyForm({ ...penaltyForm, note: e.target.value })}
                  placeholder={penaltyForm.adjustment_type === "bonus" ? "VD: Làm tốt, khách khen, hỗ trợ thêm..." : "VD: Đi muộn 30 phút, thiếu file, không đúng dresscode..."}
                />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setShowPenalty(false)} className="rounded-xl border px-4 py-2">
                Hủy
              </button>
              <button disabled={busy||!!loadError} onClick={savePenalty} className={`rounded-xl px-4 py-2 text-white ${penaltyForm.adjustment_type === "bonus" ? "bg-emerald-600" : "bg-red-600"}`}>
                {penaltyForm.adjustment_type === "bonus" ? "Lưu thưởng" : "Lưu khấu trừ"}
              </button>
            </div>
          </div>
        </div>
      )}
    </MainLayout>
  );
}
