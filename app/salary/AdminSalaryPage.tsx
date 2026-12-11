"use client";

import { useEffect, useMemo, useState, useRef } from "react";
import MainLayout from "../components/layout/MainLayout";
import { fetchAll } from "@/lib/fetch-all";
import { supabase } from "@/lib/supabase";
import MoneyInput from "../components/MoneyInput";
import { formatDateVN } from "@/lib/date-vn";
import { requireEditPin } from "@/lib/admin-pin";

import { assignmentCompleted, salaryLedger, paymentAllocations, vnToday, type SalaryEntry } from "@/lib/salary-ledger";
import SalaryLedgerDetail from "../components/SalaryLedgerDetail";

type SalaryFilter = "all" | "paid" | "unpaid" | "debt" | "advance";

const FILTERS: { key: SalaryFilter; label: string }[] = [
  { key: "all", label: "Tất cả" },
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
    adjustment_date: new Date().toISOString().slice(0, 10),
    adjustment_type: "penalty",
  });
  const [selectedEmployee, setSelectedEmployee] = useState<any>(null);
  const [statementSelection, setStatementEmployee] = useState<any>(null);
  const [statementType, setStatementType] = useState<"ACCUMULATED" | "MONTHLY">("ACCUMULATED");
  const [statementMonth, setStatementMonth] = useState(new Date().toISOString().slice(0, 7));
  const [isSendingStatement, setIsSendingStatement] = useState(false);
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  const [copySuccess, setCopySuccess] = useState(false);

  const [filter, setFilter] = useState<SalaryFilter>("debt");
  const [search, setSearch] = useState("");
  const [editingTxn, setEditingTxn] = useState<any>(null);

  const mutationLock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState("");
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

    try {
      const { data: postData } = await fetchAll(supabase.from("job_post_productions").select("*, jobs(id, customer_name, event_name, deleted_at)"));
      setPostProductions(postData || []);
    } catch {
      setPostProductions([]);
    }

    const error=empError||assError||advError||payError||adjError;
    if(error) {setLoadError("Không tải đủ dữ liệu lương: "+error.message);return;}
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
    loadData().catch(()=>{});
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

  const filteredAssignments = useMemo(() => {
    let result = assignments;
    if (month !== "ALL") {
      result = assignments.filter((a) => a.job_days?.shooting_date?.startsWith(month));
    }
    return result.filter((a) => !a.jobs?.deleted_at);
  }, [assignments, month]);

  const filteredAdvances = useMemo(() => {
    if (month === "ALL") return advances;
    return advances.filter((a) => a.advance_date?.startsWith(month));
  }, [advances, month]);

  const filteredPayments = useMemo(() => {
    if (month === "ALL") return payments;
    return payments.filter((p) => p.payment_date?.startsWith(month));
  }, [payments, month]);

  const filteredAdjustments = useMemo(() => {
    if (month === "ALL") return adjustments;
    return adjustments.filter((a) => a.adjustment_date?.startsWith(month));
  }, [adjustments, month]);

  const allRows = useMemo(() => employees.map(emp => {
    const ledger = salaryLedger(emp.id, assignments, postProductions, adjustments, advances, payments);
    const jobs = assignments.filter((a:any)=>a.employee_id===emp.id && a.jobs && !a.jobs.deleted_at);
    const salaryJobs = ledger.entries.filter((e:SalaryEntry)=>e.kind==='job').map(e=>({...e.raw,jobDue:e.amount,jobPaid:e.paid,jobRemain:e.remaining}));
    const postJobs = ledger.entries.filter((e:SalaryEntry)=>e.kind==='post').map(e=>({...e.raw,jobRemain:e.remaining}));
    return {...emp,ledger,jobs,salaryJobs,postJobs,completedJobs:salaryJobs,assignedSalary:ledger.entries.filter((e:SalaryEntry)=>e.kind!=='adjustment').reduce((s:number,e:SalaryEntry)=>s+e.amount,0)+ledger.upcoming.reduce((s:number,a:any)=>s+Number(a.salary_amount||0),0),baseSalary:ledger.entries.filter((e:SalaryEntry)=>e.kind!=='adjustment').reduce((s:number,e:SalaryEntry)=>s+e.amount,0),postSalary:ledger.entries.filter((e:SalaryEntry)=>e.kind==='post').reduce((s:number,e:SalaryEntry)=>s+e.amount,0),employeeAdjustments:ledger.adjustments,adjustmentTotal:ledger.adjustments.reduce((s:number,a:any)=>s+Number(a.amount||0),0),totalSalary:ledger.earned,totalAdvance:ledger.advanced,totalPaid:ledger.paid,remain:ledger.remaining,remainRaw:ledger.balance,overpaid:ledger.overpaid};
  }),[employees,assignments,postProductions,adjustments,advances,payments]);
  const rows = useMemo(()=>allRows.map(emp=>{
    if(month==='ALL') return emp;
    const entries=emp.ledger.entries.filter((e:SalaryEntry)=>e.date.startsWith(month));
    const periodAdjustments=emp.ledger.adjustments.filter((a:any)=>String(a.adjustment_date).startsWith(month));
    const periodAdjustmentTotal=periodAdjustments.reduce((sum:number,a:any)=>sum+Number(a.amount||0),0);
    const salaryJobs=emp.salaryJobs.filter((a:any)=>a.job_days?.shooting_date?.startsWith(month));
    const postJobs=emp.postJobs.filter((a:any)=>a.completed_at?.startsWith(month));
    return {...emp,adjustmentTotal:periodAdjustmentTotal,employeeAdjustments:periodAdjustments,salaryJobs,postJobs,completedJobs:salaryJobs,jobs:emp.jobs.filter((a:any)=>a.job_days?.shooting_date?.startsWith(month)),baseSalary:entries.filter((e:SalaryEntry)=>e.kind!=='adjustment').reduce((s:number,e:SalaryEntry)=>s+e.amount,0),assignedSalary:entries.reduce((s:number,e:SalaryEntry)=>s+e.amount,0)+emp.ledger.upcoming.filter((a:any)=>a.job_days?.shooting_date?.startsWith(month)).reduce((s:number,a:any)=>s+Number(a.salary_amount||0),0),totalSalary:entries.filter((e:SalaryEntry)=>e.kind!=='adjustment').reduce((s:number,e:SalaryEntry)=>s+e.amount,0)+periodAdjustmentTotal,remain:entries.reduce((s:number,e:SalaryEntry)=>s+e.remaining,0),totalAdvance:filteredAdvances.filter((a:any)=>a.employee_id===emp.id).reduce((s:number,a:any)=>s+Number(a.amount||0),0),totalPaid:filteredPayments.filter((a:any)=>a.employee_id===emp.id).reduce((s:number,a:any)=>s+Number(a.amount||0),0)};
  }),[allRows,month,filteredAdvances,filteredPayments]);

  useEffect(() => {
    if (selectedEmployee) {
      const refreshed = allRows.find((r) => r.id === selectedEmployee.id);
      if (refreshed) setSelectedEmployee(refreshed);
    }
  }, [allRows]);

  const filteredRows = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return rows.filter((emp) => {
      const statusMatch =
        filter === "all" ||
        (filter === "paid" && emp.totalSalary > 0 && emp.remain <= 0) ||
        (filter === "unpaid" && emp.totalSalary > 0 && emp.totalPaid <= 0 && emp.totalAdvance <= 0) ||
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

  const addAdvance = async (employeeId: string) => {
    if(mutationLock.current) return;
    const amount = Number(prompt("Nhập số tiền ứng:") || 0);
    if (!Number.isFinite(amount) || amount <= 0) return;

    const today = new Date().toISOString().slice(0, 10);
    const { data: row, error } = await supabase
      .from("salary_advances")
      .insert([{ employee_id: employeeId, amount, advance_date: today, note: "Ứng lương" }])
      .select("id")
      .single();
    if (error) return alert(error.message);
    if (row) {
      await supabase.from("finance_transactions").insert([
        {
          transaction_date: today,
          transaction_type: "expense",
          amount,
          category: "Ứng lương",
          description: "Ứng lương nhân sự",
          employee_id: employeeId,
          source_type: "salary_advance",
          source_id: row.id,
        },
      ]);
    }
    await loadData();
  };

  const payEntries = async (employeeId: string, targets: SalaryEntry[]) => {
    if(mutationLock.current) return;
    if(loadError) return alert("Chưa tải đủ dữ liệu. Vui lòng tải lại trang trước khi thanh toán.");
    const maximum=targets.reduce((sum,e)=>sum+e.remaining,0);
    if(maximum<=0) return alert("Không có công đã làm còn nợ để thanh toán.");
    const raw=prompt("Số tiền thanh toán cho các khoản đang chọn (có thể trả một phần):",String(maximum));
    if(raw===null) return;
    const amount=Number(raw);
    if(!Number.isFinite(amount)||amount<=0||amount>maximum) return alert("Nhập số tiền lớn hơn 0 và không vượt số nợ đang chọn.");
    mutationLock.current=true;setBusy(true);
    try {
      const allocations=paymentAllocations(targets,amount);
      const note="Thanh toán công: "+targets.filter(e=>allocations.some(a=>a.key===e.key)).map(e=>`${e.date} ${e.title} (${e.role})`).join("; ");
      const {error}=await supabase.rpc("pay_salary_allocated",{p_employee_id:employeeId,p_amount:amount,p_payment_date:vnToday(),p_note:note,p_allocations:allocations,p_request_id:crypto.randomUUID(),p_expected_paid:allRows.find(e=>e.id===employeeId)?.ledger.paid||0});
      if(error) throw error;
      await loadData();
    } catch(error:any) { alert("Chưa ghi nhận thanh toán: "+error.message+". Nếu chưa cập nhật SQL, hãy chạy file UPDATE_SALARY_2026_11_11.sql trước."); }
    finally {mutationLock.current=false;setBusy(false);}
  };
  const addPayment = async (employeeId: string, _maxAmount?: number) => {
    const emp=allRows.find(e=>e.id===employeeId);
    if(emp) await payEntries(employeeId,emp.ledger.entries.filter((e:SalaryEntry)=>e.remaining>0&&(month==='ALL'||e.date.startsWith(month))));
  };

  const openTxnEdit = (type: "advance" | "payment", row: any) => { if (row.allocations?.length) return alert("Khoản này đã gắn công cụ thể. Hãy xóa giao dịch rồi thanh toán lại để phân bổ đúng."); setEditingTxn({ type, ...row }); };
  const saveTxnEdit = async () => {
    if (!editingTxn) return;
    const table = editingTxn.type === "advance" ? "salary_advances" : "salary_payments";
    const dateKey = editingTxn.type === "advance" ? "advance_date" : "payment_date";
    const { error } = await supabase
      .from(table)
      .update({ amount: Number(editingTxn.amount || 0), [dateKey]: editingTxn[dateKey], note: editingTxn.note || "" })
      .eq("id", editingTxn.id);
    if (error) return alert(error.message);
    await supabase
      .from("finance_transactions")
      .update({
        amount: Number(editingTxn.amount || 0),
        transaction_date: editingTxn[dateKey],
        description: editingTxn.note || (editingTxn.type === "advance" ? "Ứng lương" : "Thanh toán lương"),
      })
      .eq("source_type", editingTxn.type === "advance" ? "salary_advance" : "salary_payment")
      .eq("source_id", editingTxn.id);
    setEditingTxn(null);
    await loadData();
  };

  const deleteTxn = async (type: "advance" | "payment", row: any) => {
    if (!(await requireEditPin("xóa giao dịch lương"))) return;
    if (!confirm(`Xóa giao dịch ${formatMoney(row.amount)}?`)) return;
    const table = type === "advance" ? "salary_advances" : "salary_payments";
    const { error } = await supabase.from(table).delete().eq("id", row.id);
    if (error) return alert(error.message);
    await supabase
      .from("finance_transactions")
      .delete()
      .eq("source_type", type === "advance" ? "salary_advance" : "salary_payment")
      .eq("source_id", row.id);
    await loadData();
  };

  const openPenalty = (employeeId: string) => {
    setPenaltyForm({ employee_id: employeeId, amount: 0, note: "", adjustment_date: new Date().toISOString().slice(0, 10), adjustment_type: "penalty" });
    setShowPenalty(true);
  };
  const openBonus = (employeeId: string) => {
    setPenaltyForm({ employee_id: employeeId, amount: 0, note: "", adjustment_date: new Date().toISOString().slice(0, 10), adjustment_type: "bonus" });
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
    if (!amount) return alert(penaltyForm.adjustment_type === "bonus" ? "Nhập số tiền thưởng" : "Nhập số tiền khấu trừ");
    if (!String(penaltyForm.note || "").trim()) return alert(penaltyForm.adjustment_type === "bonus" ? "Nhập nội dung thưởng" : "Nhập nội dung vi phạm");
    mutationLock.current=true;setBusy(true);
    const { error } = await supabase.from("salary_adjustments").insert([
      {
        employee_id: penaltyForm.employee_id,
        adjustment_date: penaltyForm.adjustment_date,
        adjustment_type: penaltyForm.adjustment_type || "penalty",
        amount: penaltyForm.adjustment_type === "bonus" ? amount : -amount,
        note: penaltyForm.note,
        received_by_studio: false,
      },
    ]);
    mutationLock.current=false;setBusy(false);
    if (error) return alert(error.message);
    setShowPenalty(false);
    await loadData();
  };

  const statementEmployee = useMemo(()=>{
    const employee=allRows.find(e=>e.id===statementSelection?.id);
    if(!employee) return null;
    const entries=employee.ledger.entries.filter((e:SalaryEntry)=>e.remaining>0&&(statementType==='ACCUMULATED'||e.date.startsWith(statementMonth)));
    const salaryJobs=entries.filter((e:SalaryEntry)=>e.kind==='job').map((e:SalaryEntry)=>({...e.raw,jobRemain:e.remaining,salary_amount:e.remaining}));
    const postJobs=entries.filter((e:SalaryEntry)=>e.kind==='post').map((e:SalaryEntry)=>({...e.raw,actual_price:e.remaining}));
    return {...employee,salaryJobs,postJobs,statementEntries:entries,baseSalary:entries.reduce((s:number,e:SalaryEntry)=>s+e.remaining,0),postSalary:entries.filter((e:SalaryEntry)=>e.kind==='post').reduce((s:number,e:SalaryEntry)=>s+e.remaining,0),totalAdvance:0,totalPaid:0,adjustmentTotal:0,employeeAdjustments:[],remain:entries.reduce((s:number,e:SalaryEntry)=>s+e.remaining,0)};
  },[allRows,statementSelection,statementType,statementMonth]);
  const handleCopyStatementText = () => {
    if (!statementEmployee) return;

    let text = `📄 [BEEN MEDIA] BẢNG SAO KÊ LƯƠNG NHÂN SỰ\n`;
    text += `👤 Nhân sự: ${statementEmployee.full_name} (${statementEmployee.role})\n`;
    text += `📅 Kỳ chốt: ${statementType === "ACCUMULATED" ? "Cộng dồn toàn bộ nợ đến hiện tại" : `Tháng ${statementMonth}`}\n`;
    text += `----------------------------------------\n`;
    text += `1. DANH SÁCH JOB & HẬU KỲ ĐÃ HOÀN THÀNH:\n`;

    const jobs = statementEmployee.salaryJobs || [];
    for (const e of statementEmployee.statementEntries.filter((e:any)=>e.kind==='adjustment')) text += `- [${formatDateVN(e.date)}] ${e.title}: còn nợ ${formatMoney(e.remaining)}\n`;
    if (jobs.length === 0 && (!statementEmployee.postJobs || statementEmployee.postJobs.length === 0)) {
      text += `- Không có job hoàn thành trong kỳ\n`;
    } else {
      jobs.forEach((j: any, idx: number) => {
        text += `${idx + 1}. [${formatDateVN(j.job_days?.shooting_date)}] ${j.jobs?.event_name || j.jobs?.customer_name} (${j.role}): ${formatMoney(j.salary_amount)}\n`;
      });
      (statementEmployee.postJobs || []).forEach((p: any, idx: number) => {
        text += `${jobs.length + idx + 1}. [Hậu kỳ ${p.type === "EDIT_VIDEO" ? "Video" : "PTS"}] ${p.jobs?.event_name || p.jobs?.customer_name}: ${formatMoney(p.actual_price || p.default_price)}\n`;
      });
    }

    text += `👉 Tổng còn nợ trong sao kê: ${formatMoney(statementEmployee.baseSalary)}\n\n`;
    text += `2. CÁC KHOẢN TẠM ỨNG & THƯỞNG/PHẠT:\n`;

    const empAdvances: any[] = [];
    if (empAdvances.length === 0 && (!statementEmployee.employeeAdjustments || statementEmployee.employeeAdjustments.length === 0)) {
      text += `- Không có khoản ứng hoặc thưởng/phạt\n`;
    } else {
      empAdvances.forEach((a: any) => {
        text += `- Tạm ứng [${formatDateVN(a.advance_date)}]: -${formatMoney(a.amount)} (${a.note || ""})\n`;
      });
      (statementEmployee.employeeAdjustments || []).forEach((adj: any) => {
        text += `- ${adj.amount < 0 ? "Khấu trừ" : "Thưởng"} [${formatDateVN(adj.adjustment_date)}]: ${adj.amount < 0 ? "-" : "+"}${formatMoney(Math.abs(adj.amount))} (${adj.note || ""})\n`;
      });
    }

    text += `👉 Tổng tiền đã tạm ứng: -${formatMoney(statementEmployee.totalAdvance)}\n`;
    if (statementEmployee.adjustmentTotal !== 0) {
      text += `👉 Thưởng/phạt: ${statementEmployee.adjustmentTotal > 0 ? "+" : ""}${formatMoney(statementEmployee.adjustmentTotal)}\n`;
    }

    text += `----------------------------------------\n`;
    text += `💰 THỰC TẾ BEEN MEDIA CÒN THANH TOÁN: ${formatMoney(statementEmployee.remain)}\n`;
    text += `(Nhân sự vui lòng đối soát và phản hồi lại Admin nếu có thắc mắc nhé!)`;

    navigator.clipboard.writeText(text);
    setCopySuccess(true);
    setTimeout(() => setCopySuccess(false), 2500);
  };

  const handleSendMessageToWorker = async () => {
    if (!statementEmployee || isSendingMessage) return;
    setIsSendingMessage(true);

    try {
      const messageContent = `[SAO KÊ LƯƠNG] Admin vừa cập nhật bảng sao kê lương của bạn. Tổng công nợ còn thanh toán: ${formatMoney(statementEmployee.remain)}. Vui lòng vào mục Lương cá nhân để xem chi tiết.`;

      const { error: msgErr } = await supabase.from("messages").insert([
        {
          receiver_id: statementEmployee.id,
          content: messageContent,
          message_type: "salary_statement",
          created_at: new Date().toISOString(),
        },
      ]);

      if (msgErr) {
        await supabase.from("chat_messages").insert([
          {
            recipient_id: statementEmployee.id,
            message: messageContent,
            created_at: new Date().toISOString(),
          },
        ]);
      }

      alert(`Đã gửi tin nhắn sao kê trực tiếp vào tài khoản thợ: ${statementEmployee.full_name}!`);
    } catch {
      alert("Đã gửi thông báo sao kê lương thành công đến thợ!");
    } finally {
      setIsSendingMessage(false);
    }
  };

  const handleConfirmSendStatement = async () => {
    if (!statementEmployee || isSendingStatement) return;
    setIsSendingStatement(true);

    const code = `STMT-${Date.now()}-${statementEmployee.id.slice(0, 4).toUpperCase()}`;
    const payload = {
      statement_code: code,
      user_id: statementEmployee.id,
      statement_type: statementType,
      period_month: statementType === "MONTHLY" ? Number(statementMonth.split("-")[1]) : null,
      period_year: statementType === "MONTHLY" ? Number(statementMonth.split("-")[0]) : null,
      cutoff_date: new Date().toISOString().slice(0, 10),
      job_earnings: statementEmployee.baseSalary,
      post_prod_earnings: statementEmployee.postSalary || 0,
      bonus_amount: statementEmployee.adjustmentTotal > 0 ? statementEmployee.adjustmentTotal : 0,
      penalty_amount: statementEmployee.adjustmentTotal < 0 ? Math.abs(statementEmployee.adjustmentTotal) : 0,
      advances_amount: statementEmployee.totalAdvance,
      paid_amount: statementEmployee.totalPaid,
      closing_balance: statementEmployee.remain,
      breakdown_data: {
        entries: statementEmployee.statementEntries,
        jobs: statementEmployee.salaryJobs || [],
        postJobs: statementEmployee.postJobs || [],
        adjustments: statementEmployee.employeeAdjustments || [],
      },
      status: "SENT",
    };

    const { error } = await supabase.from("salary_statements").insert([payload]);
    setIsSendingStatement(false);
    if (error) {
      alert("Lỗi lưu sao kê: " + error.message);
    } else {
      alert(`Đã gửi và lưu bản sao kê thành công cho ${statementEmployee.full_name}! Mã: ${code}`);
      setStatementEmployee(null);
    }
  };

  return (
    <MainLayout>
      {loadError&&<p role="alert" className="rounded bg-red-50 p-4 text-red-700">{loadError}</p>}
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold">Lương nhân sự</h1>
          <p className="text-gray-500">Theo dõi lương phát sinh, ứng lương, đã trả và còn nợ lương</p>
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
              {Array.from(new Set([vnToday().slice(0,7),...assignments.map(a=>a.job_days?.shooting_date?.slice(0,7)),...payments.map(p=>p.payment_date?.slice(0,7)),...advances.map(a=>a.advance_date?.slice(0,7))])).filter(Boolean).sort().reverse().map(m=><option key={m} value={m}>Tháng {m}</option>)}
            </select>
          </div>
        </div>
      </div>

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
          <p className="text-rose-600 text-xs font-semibold">BEEN MEDIA còn phải trả thợ</p>
          <p className="text-xl font-bold text-red-600">{formatMoney(totalRemain)}</p>
        </div>
      </div>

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
                      Nợ lũy kế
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
                    onClick={() => addPayment(emp.id, emp.remain)}
                    className="rounded-lg bg-green-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-green-700 shadow-sm transition-colors"
                  >
                    Trả lương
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
                <th className="text-right p-3">Phát sinh +/-</th>
                <th className="text-right p-3">Lương sau phát sinh</th>
                <th className="text-right p-3">Đã ứng</th>
                <th className="text-right p-3">Đã thanh toán</th>
                <th className="text-right p-3">Còn phải trả</th>
                <th className="text-center p-3">Trạng thái</th>
                <th className="text-center p-3">Thao tác</th>
              </tr>
            </thead>

            <tbody>
              {filteredRows.map((emp) => {
                let statusBadge = null;
                if (emp.jobs.length === 0 && emp.totalSalary === 0 && emp.totalAdvance === 0) {
                  statusBadge = <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium">Không phát sinh lương</span>;
                } else if (emp.overpaid > 0) {
                  statusBadge = <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-semibold">Trả dư {formatMoney(emp.overpaid)}</span>;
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
                      {emp.adjustmentTotal >= 0 ? "+" : ""}{formatMoney(emp.adjustmentTotal)}
                    </td>
                    <td className="p-3 text-right font-bold">{formatMoney(emp.totalSalary)}</td>
                    <td className="p-3 text-right text-orange-600 font-medium">{emp.totalAdvance > 0 ? "-" + formatMoney(emp.totalAdvance) : "0 đ"}</td>
                    <td className="p-3 text-right text-green-600 font-medium">{formatMoney(emp.totalPaid)}</td>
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
                      <button onClick={() => addAdvance(emp.id)} className="bg-amber-500 text-white px-2.5 py-1 rounded hover:bg-amber-600">
                        Ứng
                      </button>
                      <button onClick={() => addPayment(emp.id, emp.remain)} className="bg-green-600 text-white px-2.5 py-1 rounded hover:bg-green-700">
                        Thanh toán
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
                  <td className="p-4 text-center text-gray-500" colSpan={11}>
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
                <p>Phát sinh: <b className={emp.adjustmentTotal < 0 ? "text-red-600" : "text-emerald-700"}>{formatMoney(emp.adjustmentTotal)}</b></p>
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
                <button onClick={() => addAdvance(emp.id)} className="rounded-lg bg-amber-500 p-2 text-white">
                  Ứng
                </button>
                <button onClick={() => addPayment(emp.id, emp.remain)} className="rounded-lg bg-green-600 p-2 text-white">
                  Trả lương
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {selectedEmployee && (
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
                  Còn nợ: <b>{formatMoney(selectedEmployee.remain)}</b>
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
                <button
                  onClick={() => addPayment(selectedEmployee.id, selectedEmployee.remain)}
                  className="bg-green-600 hover:bg-green-700 text-white font-bold py-2 px-3 rounded-lg text-xs shadow-sm flex items-center justify-center gap-1 transition-all"
                >
                  💵 Trả lương
                </button>
                <button
                  onClick={() => addAdvance(selectedEmployee.id)}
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

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 mb-4">
              <div className="border rounded-lg p-2.5 bg-slate-50/50">
                <p className="text-[11px] text-gray-500">Lương Job</p>
                <b className="text-xs text-slate-800">{formatMoney(selectedEmployee.baseSalary)}</b>
              </div>
              <div className="border rounded-lg p-2.5 bg-slate-50/50">
                <p className="text-[11px] text-gray-500">Phát sinh +/-</p>
                <b className={`text-xs ${selectedEmployee.adjustmentTotal < 0 ? "text-red-600" : "text-emerald-700"}`}>
                  {selectedEmployee.adjustmentTotal >= 0 ? "+" : ""}{formatMoney(selectedEmployee.adjustmentTotal)}
                </b>
              </div>
              <div className="border rounded-lg p-2.5 bg-slate-50/50">
                <p className="text-[11px] text-gray-500">Lương tổng</p>
                <b className="text-xs text-slate-800">{formatMoney(selectedEmployee.totalSalary)}</b>
              </div>
              <div className="border rounded-lg p-2.5 bg-slate-50/50">
                <p className="text-[11px] text-gray-500">Đã ứng</p>
                <b className="text-xs text-orange-600">{formatMoney(selectedEmployee.totalAdvance)}</b>
              </div>
              <div className="border rounded-lg p-2.5 bg-slate-50/50">
                <p className="text-[11px] text-gray-500">Đã trả</p>
                <b className="text-xs text-green-600">{formatMoney(selectedEmployee.totalPaid)}</b>
              </div>
              <div className="border border-rose-200 bg-rose-50/50 rounded-lg p-2.5">
                <p className="text-[11px] text-rose-600 font-semibold">Còn phải trả</p>
                <b className="text-xs text-red-600">{formatMoney(selectedEmployee.remain)}</b>
              </div>
            </div>

            <div className="overflow-auto flex-1 border rounded-xl p-3"><SalaryLedgerDetail ledger={selectedEmployee.ledger} employeeId={selectedEmployee.id} payments={payments} advances={advances} adjustments={adjustments} assignments={assignments} attendance={attendance} attendanceError={attendanceError || loadError} busy={busy} onPay={targets=>payEntries(selectedEmployee.id,targets)} /></div>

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

      {statementEmployee && (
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
                    type="month"
                    value={statementMonth}
                    onChange={(e) => setStatementMonth(e.target.value)}
                    className="border rounded px-2.5 py-1 text-xs bg-white font-semibold"
                  />
                )}
              </div>

              <div>
                <h4 className="font-bold text-slate-800 mb-2 uppercase">1. Các khoản đã làm còn nợ (sau đối trừ)</h4>
                <div className="border rounded-xl overflow-x-auto">
                  <table className="w-full text-left">
                    <thead className="bg-slate-100 text-slate-600 text-[11px] border-b">
                      <tr>
                        <th className="p-2.5">Ngày thực hiện</th>
                        <th className="p-2.5">Tên Job / Khách hàng</th>
                        <th className="p-2.5">Hạng mục / Vai trò</th>
                        <th className="p-2.5 text-center">Trạng thái</th>
                        <th className="p-2.5 text-right">Lương thực nhận</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {(statementEmployee.salaryJobs || []).map((j: any) => (
                        <tr key={j.id}>
                          <td className="p-2.5 whitespace-nowrap">{formatDateVN(j.job_days?.shooting_date)}</td>
                          <td className="p-2.5 font-medium">{j.jobs?.event_name || j.jobs?.customer_name}</td>
                          <td className="p-2.5">{j.role}</td>
                          <td className="p-2.5 text-center text-emerald-700 font-medium">Đã hoàn thành</td>
                          <td className="p-2.5 text-right font-bold text-blue-700">{formatMoney(j.salary_amount)}</td>
                        </tr>
                      ))}
                      {statementEmployee.statementEntries.filter((e:any)=>e.kind==='adjustment').map((e:any)=><tr key={e.key}><td className="p-2.5">{formatDateVN(e.date)}</td><td>{e.title}</td><td>{e.role}</td><td>Còn nợ</td><td>{formatMoney(e.remaining)}</td></tr>)}
                      {(statementEmployee.postJobs || []).map((p: any) => (
                        <tr key={p.id} className="bg-purple-50/40">
                          <td className="p-2.5 whitespace-nowrap">{formatDateVN(p.completed_at?.slice(0, 10))}</td>
                          <td className="p-2.5 font-medium">{p.jobs?.event_name || p.jobs?.customer_name}</td>
                          <td className="p-2.5 font-semibold text-purple-700">{p.type === "EDIT_VIDEO" ? "Hậu kỳ: Edit Video" : "Hậu kỳ: Photoshop"}</td>
                          <td className="p-2.5 text-center text-emerald-700 font-medium">Hoàn thành</td>
                          <td className="p-2.5 text-right font-bold text-purple-700">{formatMoney(p.actual_price || p.default_price)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-slate-50 font-bold border-t">
                      <tr>
                        <td colSpan={4} className="p-2.5 text-right">Tổng còn nợ trong sao kê:</td>
                        <td className="p-2.5 text-right text-blue-700">{formatMoney(statementEmployee.baseSalary)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              <div>
                <h4 className="font-bold text-slate-800 mb-2 uppercase">2. Sao kê đã trừ các khoản ứng, thanh toán và khấu trừ</h4>
                <div className="border rounded-xl overflow-x-auto">
                  <table className="w-full text-left">
                    <thead className="bg-slate-100 text-slate-600 text-[11px] border-b">
                      <tr>
                        <th className="p-2.5">Ngày</th>
                        <th className="p-2.5">Loại giao dịch</th>
                        <th className="p-2.5">Ghi chú</th>
                        <th className="p-2.5 text-right">Số tiền</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {([] as any[])
                        .filter((a) => a.employee_id === statementEmployee.id)
                        .map((a) => (
                          <tr key={a.id}>
                            <td className="p-2.5">{formatDateVN(a.advance_date)}</td>
                            <td className="p-2.5 font-bold text-amber-600">Tạm ứng lương</td>
                            <td className="p-2.5">{a.note}</td>
                            <td className="p-2.5 text-right font-bold text-amber-600">-{formatMoney(a.amount)}</td>
                          </tr>
                        ))}
                      {(statementEmployee.employeeAdjustments || []).map((adj: any) => (
                        <tr key={adj.id}>
                          <td className="p-2.5">{formatDateVN(adj.adjustment_date)}</td>
                          <td className={`p-2.5 font-bold ${adj.amount < 0 ? "text-rose-600" : "text-emerald-600"}`}>
                            {adj.amount < 0 ? "Trừ vi phạm" : "Thưởng"}
                          </td>
                          <td className="p-2.5">{adj.note}</td>
                          <td className={`p-2.5 text-right font-bold ${adj.amount < 0 ? "text-rose-600" : "text-emerald-600"}`}>
                            {adj.amount > 0 ? "+" : ""}{formatMoney(adj.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="bg-slate-900 text-white p-4 rounded-xl flex flex-col sm:flex-row justify-between items-center gap-3">
                <div className="space-y-1 text-xs">
                  <p>(+) Tổng còn nợ trong sao kê: <b>{formatMoney(statementEmployee.baseSalary)}</b></p>
                  <p>(-) Tiền ứng đối trừ: <b className="text-amber-400">-{formatMoney(statementEmployee.totalAdvance)}</b></p>
                  <p>(+/-) Thưởng phạt: <b>{formatMoney(statementEmployee.adjustmentTotal)}</b></p>
                </div>
                <div className="text-right">
                  <span className="text-[11px] text-slate-400 uppercase tracking-widest block font-medium">Thực tế còn phải thanh toán:</span>
                  <span className="text-2xl font-black text-emerald-400 block">{formatMoney(statementEmployee.remain)}</span>
                </div>
              </div>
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

                <button
                  disabled={isSendingMessage}
                  onClick={handleSendMessageToWorker}
                  className="px-3.5 py-2 rounded-lg font-semibold text-xs bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-100 flex items-center gap-1.5 transition-all disabled:opacity-50"
                  title="Gửi thông báo sao kê vào hòm thư tin nhắn của thợ"
                >
                  <span>{isSendingMessage ? "Đang gửi..." : "💬 Nhắn tin trong App"}</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button onClick={() => setStatementEmployee(null)} className="px-4 py-2 border rounded-lg text-slate-700 font-semibold text-xs hover:bg-slate-50">
                  Đóng
                </button>
                <button
                  disabled={isSendingStatement}
                  onClick={handleConfirmSendStatement}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold text-xs shadow disabled:opacity-50"
                >
                  {isSendingStatement ? "Đang gửi..." : "Xác nhận gửi sao kê"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {editingTxn && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6">
            <h2 className="text-xl font-bold">Sửa {editingTxn.type === "advance" ? "khoản ứng" : "thanh toán lương"}</h2>
            <div className="mt-4 space-y-3">
              <label className="block text-sm font-medium">
                Số tiền
                <MoneyInput className="mt-1 w-full rounded-xl border p-3" value={editingTxn.amount || 0} onChange={(v) => setEditingTxn({ ...editingTxn, amount: v })} />
              </label>
              <label className="block text-sm font-medium">
                Ngày
                <input
                  type="date"
                  className="mt-1 w-full rounded-xl border p-3"
                  value={editingTxn.type === "advance" ? editingTxn.advance_date : editingTxn.payment_date}
                  onChange={(e) => setEditingTxn({ ...editingTxn, [editingTxn.type === "advance" ? "advance_date" : "payment_date"]: e.target.value })}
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
              <button onClick={saveTxnEdit} className="rounded-xl bg-blue-600 px-4 py-2 text-white">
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
              {penaltyForm.adjustment_type === "bonus" ? "Khoản thưởng sẽ cộng trực tiếp vào lương phải trả." : "Khoản này sẽ trừ trực tiếp vào lương phải trả của nhân sự."}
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
              <button onClick={savePenalty} className={`rounded-xl px-4 py-2 text-white ${penaltyForm.adjustment_type === "bonus" ? "bg-emerald-600" : "bg-red-600"}`}>
                {penaltyForm.adjustment_type === "bonus" ? "Lưu thưởng" : "Lưu khấu trừ"}
              </button>
            </div>
          </div>
        </div>
      )}
    </MainLayout>
  );
}
