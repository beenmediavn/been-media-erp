"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getSession, canAccess } from "@/lib/auth";
import { requireEditPin } from "@/lib/admin-pin";
import { useBranding } from "./useBranding";
import {
  EMPTY_BANK, readDeviceBank, writeDeviceBank, validBank, normalizeBank,
  receiptFingerprint, issueTimeVN, vnd, type CustomerReceipt, type ReceiptBank,
} from "@/lib/customer-receipt";
import { loadReceipt, receiptHistory, logReceipt, receiptActor, type ReceiptLog, type ExportFormat } from "@/lib/receipt-data";
import { renderReceiptPages, pdfBlob, jpegBlob, downloadBlob, printPages } from "@/lib/receipt-render";

const btn = "rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";
const field = "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm";
const msg = (error:unknown) => error instanceof Error ? error.message : "Có lỗi. Vui lòng thử lại.";
function newIdentity() {
  const at=new Date().toISOString();
  const day=new Date(at).toLocaleDateString("sv-SE",{timeZone:"Asia/Ho_Chi_Minh"}).replace(/-/g,"");
  return {id:"PT-"+day+"-"+crypto.randomUUID().slice(0,8).toUpperCase(),at};
}

export default function CustomerReceiptDialog({jobId,customerId,onClose}:{
  jobId:string; customerId?:string; onClose:()=>void;
}) {
  const brand=useBranding();
  const [receipt,setReceipt]=useState<CustomerReceipt|null>(null);
  const [bank,setBank]=useState<ReceiptBank>({...EMPTY_BANK});
  const [draft,setDraft]=useState<ReceiptBank>({...EMPTY_BANK});
  const [showBank,setShowBank]=useState(false);
  const [canEditBank,setCanEditBank]=useState(false);
  const [includeQr,setIncludeQr]=useState(true);
  const [confirmBank,setConfirmBank]=useState(false);
  const [confirmMismatch,setConfirmMismatch]=useState(false);
  const [loading,setLoading]=useState(true);
  const [rendering,setRendering]=useState(false);
  const [busy,setBusy]=useState<ExportFormat|null>(null);
  const [bankSaving,setBankSaving]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [renderError,setRenderError]=useState("");
  const [history,setHistory]=useState<ReceiptLog[]>([]);
  const [historyError,setHistoryError]=useState("");
  const [pages,setPages]=useState<HTMLCanvasElement[]>([]);
  const [pageIndex,setPageIndex]=useState(0);
  const flight=useRef(false);
  const alive=useRef(true);
  const renderVersion=useRef(0);
  const [revision,setRevision]=useState(0);

  const refreshHistory=async()=>{
    try{const rows=await receiptHistory(jobId);if(alive.current){setHistory(rows);setHistoryError("");}}
    catch(e){if(alive.current)setHistoryError(msg(e));}
  };
  useEffect(()=>{
    alive.current=true;setError("");setNotice("");setReceipt(null);setPages([]);setHistory([]);setHistoryError("");
    setLoading(true);setConfirmMismatch(false);setConfirmBank(false);
    const session=getSession();
    setCanEditBank(!!session && session.role==="admin");
    let active=true;
    if(!session||!canAccess(session.role,"receipt")){
      setError("Bạn không có quyền xuất phiếu.");setLoading(false);return;
    }
    const b=readDeviceBank();setBank(b);setDraft(b);
    const {id,at}=newIdentity();
    loadReceipt(jobId,id,at,customerId).then(r=>{if(active)setReceipt(r);})
      .catch(e=>{if(active)setError(msg(e));}).finally(()=>{if(active)setLoading(false);});
    receiptHistory(jobId).then(rows=>{if(active)setHistory(rows);}).catch(e=>{if(active)setHistoryError(msg(e));});
    return ()=>{active=false;alive.current=false;};
  },[jobId,customerId,revision]);
  useEffect(()=>{
    if(!receipt)return;
    const version=++renderVersion.current;
    setRendering(true);setPages([]);setPageIndex(0);setRenderError("");
    renderReceiptPages(receipt,includeQr?bank:EMPTY_BANK,brand.logo)
      .then(p=>{if(renderVersion.current===version)setPages(p);})
      .catch(e=>{if(renderVersion.current===version)setRenderError(msg(e));})
      .finally(()=>{if(renderVersion.current===version)setRendering(false);});
    return ()=>{renderVersion.current++;};
  },[receipt,bank,includeQr,brand.logo]);
  useEffect(()=>{
    const listener=(e:KeyboardEvent)=>{if(e.key==="Escape"&&!flight.current)onClose();};
    window.addEventListener("keydown",listener);
    return()=>window.removeEventListener("keydown",listener);
  },[onClose]);

  const hasQr=!!receipt && receipt.balance>0 && includeQr && validBank(bank);
  const blocked=loading||rendering||!receipt||!pages.length||!!busy||bankSaving||
    (hasQr&&!confirmBank)||(!!receipt?.historyDifference&&!confirmMismatch);

  async function saveBank(clear=false) {
    if(flight.current||bankSaving)return;
    setBankSaving(true);setError("");setNotice("");
    try {
      if(receiptActor().role!=="admin")throw new Error("Chỉ Admin được cấu hình tài khoản nhận tiền.");
      const normalized=normalizeBank(draft);
      if(!clear&&!validBank(normalized))throw new Error("Nhập BIN 6 số, tên ngân hàng, số tài khoản 3–19 số và tên chủ tài khoản.");
      if(!(await requireEditPin(clear?"xóa tài khoản nhận QR trên thiết bị":"lưu tài khoản nhận QR trên thiết bị")))return;
      writeDeviceBank(clear?null:normalized);
      const saved=clear?{...EMPTY_BANK}:normalized;setBank(saved);setDraft(saved);setConfirmBank(false);setIncludeQr(true);setShowBank(false);
      setNotice(clear?"Đã xóa tài khoản trên thiết bị này.":"Đã lưu tài khoản trên thiết bị này. Hãy quét thử QR và xác nhận người nhận trước khi gửi khách.");
    } catch(e){setError(msg(e));} finally {setBankSaving(false);}
  }
  async function exportFile(format:ExportFormat) {
    if(blocked||flight.current||!receipt)return;
    flight.current=true;setBusy(format);setError("");setNotice("");
    let popup:Window|null=null;
    try {
      receiptActor();
      if(format==="IN"){
        popup=window.open("","_blank");
        if(!popup)throw new Error("Trình duyệt chặn cửa sổ in. Cho phép cửa sổ bật lên rồi thử lại.");
        popup.document.title="Phiếu thanh toán BEEN MEDIA";
        popup.document.body.textContent="Đang chuẩn bị phiếu in...";
      }
      // Re-read at export time rather than trusting a stale Job modal.
      const fresh=await loadReceipt(jobId,receipt.receiptId,receipt.issuedAt,customerId);
      if(receiptFingerprint(fresh)!==receiptFingerprint(receipt)){
        setReceipt(fresh);setConfirmBank(false);setConfirmMismatch(false);
        throw new Error("Dữ liệu thanh toán đã thay đổi. Phiếu đã cập nhật; kiểm tra lại rồi xuất.");
      }
      if(hasQr && JSON.stringify(readDeviceBank())!==JSON.stringify(bank)){
        setBank(readDeviceBank());setConfirmBank(false);
        throw new Error("Tài khoản nhận tiền đã thay đổi. Vui lòng kiểm tra lại.");
      }
      const filename="BEEN_"+receipt.receiptId;
      let blob:Blob|null=null;
      if(format==="PDF")blob=await pdfBlob(pages);
      if(format==="JPG")blob=await jpegBlob(pages[pageIndex]);
      // Record an export request only after a valid artifact has been created.
      await logReceipt(fresh,format,format==="JPG"?pageIndex+1:undefined);
      if(format==="IN" && popup)await printPages(popup,pages);
      else if(blob)downloadBlob(blob,filename+(format==="PDF"?".pdf":"_trang_"+(pageIndex+1)+".jpg"));
      setNotice(format==="IN"?"Đã mở bản in A4.":format==="PDF"?"Đã tạo file PDF. Kiểm tra thư mục tải xuống.":"Đã tạo ảnh JPG trang "+(pageIndex+1)+".");
      await refreshHistory();
    }catch(e){
      if(popup&&!popup.closed)popup.close();
      setError(msg(e));
    }finally{flight.current=false;setBusy(null);}
  }

  if(typeof document==="undefined")return null;
  return createPortal(
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/65 p-2 sm:p-5">
      <section role="dialog" aria-modal="true" aria-label="Xuất phiếu thanh toán" className="flex max-h-[96dvh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white text-slate-800 shadow-2xl">
        <header className="flex items-start justify-between border-b border-slate-200 px-4 py-3 sm:px-6 sm:py-4">
          <div><h2 className="text-xl font-bold">Xuất phiếu thanh toán</h2>
            <p className="mt-1 text-xs text-slate-500">Phiếu gửi khách hàng • Không phải hóa đơn điện tử VAT</p>
          </div>
          <button autoFocus aria-label="Đóng phiếu" disabled={!!busy||bankSaving} className="rounded-lg px-3 py-2 text-lg font-bold text-slate-500 hover:bg-slate-100 disabled:opacity-50" onClick={onClose}>✕</button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
          {error&&<p role="alert" className="mb-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
          {notice&&<p role="status" className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
          {loading&&<div role="status" className="p-12 text-center text-slate-500">Đang tải dữ liệu Job và lịch sử thanh toán…</div>}
          {!loading&&!receipt&&<div className="py-6 text-center"><button onClick={()=>setRevision(v=>v+1)} className={btn}>Tải lại dữ liệu</button></div>}
          {receipt&&<div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className="min-w-0 rounded-2xl bg-slate-100 p-2 sm:p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">Bản xem trước</span>
                {pages.length>0&&<div className="flex items-center gap-2 text-xs">
                  <button aria-label="Trang trước" disabled={pageIndex===0||!!busy} onClick={()=>setPageIndex(i=>i-1)} className="rounded-lg border bg-white px-3 py-1.5 disabled:opacity-40">‹</button>
                  <span>Trang {pageIndex+1}/{pages.length}</span>
                  <button aria-label="Trang sau" disabled={pageIndex===pages.length-1||!!busy} onClick={()=>setPageIndex(i=>i+1)} className="rounded-lg border bg-white px-3 py-1.5 disabled:opacity-40">›</button>
                </div>}
              </div>
              {rendering?<p className="py-14 text-center text-sm text-slate-500">Đang tạo bản xem trước…</p>:
                renderError?<p role="alert" className="py-6 text-sm text-rose-700">{renderError}</p>:
                pages[pageIndex]&&
                // Canvas output is the exact page used for JPG, PDF and print.
                // eslint-disable-next-line @next/next/no-img-element
                <img alt={"Bản xem trước phiếu "+receipt.receiptId+", trang "+(pageIndex+1)} className="mx-auto block h-auto w-full max-w-[640px] rounded-sm bg-white shadow-md" src={pages[pageIndex].toDataURL("image/png")}/>}
            </div>
            <aside className="min-w-0 space-y-4">
              <div className="rounded-xl border border-slate-200 p-4">
                <p className="text-sm font-semibold text-slate-500">Số tiền còn phải thanh toán</p>
                <p className="mt-1 text-2xl font-black tabular-nums text-emerald-700">{vnd(receipt.balance)}</p>
                <p className="mt-1 text-xs text-slate-500">{receipt.overpaid>0?"Đã thanh toán thừa "+vnd(receipt.overpaid):"Đã thu "+vnd(receipt.paid)+" / "+vnd(receipt.total)}</p>
              </div>
              {receipt.balance>0&&<div className="rounded-xl border border-slate-200 p-4">
                <div className="flex items-center justify-between gap-2"><h3 className="font-bold">QR chuyển khoản</h3>
                  {canEditBank&&<button disabled={!!busy||bankSaving} className="text-sm font-semibold text-blue-700 underline" onClick={()=>{setDraft(bank);setShowBank(v=>!v);}}>{showBank?"Đóng cài đặt":"Cài đặt"}</button>}
                </div>
                {validBank(bank)?<>
                  <label className="mt-3 flex items-start gap-2 text-sm"><input type="checkbox" disabled={!!busy||bankSaving} checked={includeQr} onChange={e=>{setIncludeQr(e.target.checked);setConfirmBank(false);}} className="mt-1"/> Hiện QR số tiền còn nợ trên phiếu</label>
                  {includeQr&&<>
                    <p className="mt-2 break-words text-xs text-slate-600">{bank.bankName} • {bank.account}<br/>{bank.accountName}</p>
                    <label className="mt-3 flex items-start gap-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900"><input type="checkbox" className="mt-0.5" disabled={!!busy} checked={confirmBank} onChange={e=>setConfirmBank(e.target.checked)}/> Tôi đã kiểm tra đúng tài khoản nhận tiền và thông tin QR.</label>
                  </>}
                </>:<p className="mt-2 text-sm text-slate-500">Thiết bị chưa có tài khoản nhận tiền. Có thể xuất phiếu không kèm QR{canEditBank?" hoặc bấm Cài đặt để thêm":". Nhờ Admin cấu hình trên thiết bị này"}.</p>}
                {showBank&&canEditBank&&<div className="mt-3 space-y-3 border-t pt-3">
                  <p className="text-xs text-slate-500">Chỉ lưu trên trình duyệt này; không ghi thông tin ngân hàng vào cơ sở dữ liệu mở của ERP. Kiểm tra BIN trong danh sách ngân hàng chính thức.</p>
                  <label className="block text-xs font-semibold">Mã BIN ngân hàng (6 số)<input className={field} inputMode="numeric" maxLength={6} value={draft.bin} onChange={e=>setDraft({...draft,bin:e.target.value.replace(/\D/g,"")})}/></label>
                  <label className="block text-xs font-semibold">Tên ngân hàng<input className={field} maxLength={80} value={draft.bankName} onChange={e=>setDraft({...draft,bankName:e.target.value})}/></label>
                  <label className="block text-xs font-semibold">Số tài khoản<input className={field} inputMode="numeric" maxLength={19} value={draft.account} onChange={e=>setDraft({...draft,account:e.target.value.replace(/\D/g,"")})}/></label>
                  <label className="block text-xs font-semibold">Tên chủ tài khoản<input className={field} maxLength={100} value={draft.accountName} onChange={e=>setDraft({...draft,accountName:e.target.value})}/></label>
                  <div className="flex flex-wrap gap-2"><button className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50" disabled={bankSaving||!!busy} onClick={()=>saveBank()}>{bankSaving?"Đang lưu…":"Lưu tài khoản"}</button>
                    {validBank(bank)&&<button className={btn} disabled={bankSaving||!!busy} onClick={()=>saveBank(true)}>Xóa tài khoản</button>}</div>
                </div>}
              </div>}
              {!!receipt.historyDifference&&<label className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <input type="checkbox" className="mt-1" disabled={!!busy} checked={confirmMismatch} onChange={e=>setConfirmMismatch(e.target.checked)}/>
                <span>Lịch sử thu chênh {vnd(Math.abs(receipt.historyDifference))} so với số đã thu trên Job. Tôi đã đối chiếu và đồng ý xuất phiếu có ghi chú chênh lệch.</span>
              </label>}
              <div className="rounded-xl border border-slate-200 p-4">
                <h3 className="mb-2 font-bold">Lịch sử xuất phiếu</h3>
                {historyError&&<p className="text-xs text-rose-700">{historyError}</p>}
                {!history.length&&!historyError&&<p className="text-xs text-slate-500">Chưa có lượt xuất.</p>}
                <div className="max-h-48 space-y-2 overflow-y-auto">{history.map(item=><div key={item.id} className="border-b border-slate-100 pb-2 text-xs">
                  <div className="font-semibold">{item.actor_name||"Không rõ"}</div>
                  <div className="text-slate-500">{issueTimeVN(item.created_at)}</div><div className="break-words">{item.note}</div>
                </div>)}</div>
              </div>
            </aside>
          </div>}
        </div>
        <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-white p-3 sm:px-6 sm:py-4">
          <button onClick={onClose} disabled={!!busy||bankSaving} className={btn}>Đóng</button>
          <button onClick={()=>exportFile("IN")} disabled={blocked} className={btn}>{busy==="IN"?"Đang tạo…":"In A4"}</button>
          <button onClick={()=>exportFile("JPG")} disabled={blocked} className={btn}>{busy==="JPG"?"Đang tạo…":pages.length>1?"Tải JPG trang "+(pageIndex+1):"Tải JPG"}</button>
          <button onClick={()=>exportFile("PDF")} disabled={blocked} className="rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50">{busy==="PDF"?"Đang tạo…":"Tải PDF"}</button>
        </footer>
      </section>
    </div>,document.body
  );
}
