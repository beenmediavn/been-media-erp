import { supabase } from "@/lib/supabase";
import { getSession, canAccess } from "@/lib/auth";
import { fetchAll } from "@/lib/fetch-all";
import { buildReceipt, type CustomerReceipt } from "./customer-receipt";

export function receiptActor() {
  const user = getSession();
  if (!user || !canAccess(user.role, "receipt")) throw new Error("Tài khoản không được cấp quyền xuất phiếu.");
  return user;
}
export type ExportFormat = "PDF" | "JPG" | "IN";
export type ReceiptLog = { id:string; actor_name:string|null; created_at:string; note:string|null };
export async function loadReceipt(jobId:string, receiptId:string, issuedAt:string, customerId?:string) {
  receiptActor();
  let query = supabase.from("jobs").select(
    "id,job_code,customer_id,customer_name,event_name,service,total_price,extra_fee,deposit,debt,customers(full_name),job_days(shooting_date)"
  ).eq("id",jobId).is("deleted_at",null);
  if (customerId) query = query.eq("customer_id",customerId);
  const [{data:job,error:jobError}, {data:payments,error:payError}] = await Promise.all([
    query.maybeSingle(),
    // All pages. Deliberately omit raw notes (can contain internal information).
    fetchAll(supabase.from("customer_payments").select("id,amount,payment_date,created_at,payment_type,method").eq("job_id",jobId)),
  ]);
  if (jobError || !job) throw new Error("Không đọc được Job hoặc Job đã bị xóa.");
  if (payError) throw new Error("Không tải được lịch sử thanh toán. Hãy thử lại.");
  return buildReceipt(job, payments, receiptId, issuedAt);
}
export async function receiptHistory(jobId:string):Promise<ReceiptLog[]> {
  receiptActor();
  const {data,error}=await supabase.from("audit_logs").select("id,actor_name,created_at,note")
    .eq("entity_type","customer_receipt").eq("entity_id",jobId).eq("action","EXPORT_RECEIPT")
    .order("created_at",{ascending:false}).limit(50);
  if (error) throw new Error("Không tải được nhật ký xuất phiếu.");
  return data || [];
}
export async function logReceipt(r:CustomerReceipt, format:ExportFormat, page?:number) {
  const user=receiptActor();
  const description = format === "IN" ? "Yêu cầu in A4" : format + (page ? " trang "+page : "");
  const {error}=await supabase.from("audit_logs").insert({
    actor_id:user.id, actor_name:user.full_name || user.username, action:"EXPORT_RECEIPT",
    entity_type:"customer_receipt", entity_id:r.jobId,
    note:description+" • "+r.receiptId+" • Còn lại "+r.balance.toLocaleString("vi-VN")+" đ",
    after_data:{receipt_id:r.receiptId,format,page:page??null,issued_at:r.issuedAt,total:r.total,paid:r.paid,balance:r.balance,overpaid:r.overpaid}
  });
  if (error) throw new Error("Không lưu được nhật ký xuất phiếu. Chưa xuất tài liệu; vui lòng thử lại.");
}
