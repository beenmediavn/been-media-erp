// Customer-facing receipt model. Job.total_price already includes extra_fee.
export type ReceiptBank = {
  bin: string;
  bankName: string;
  account: string;
  accountName: string;
};
export type ReceiptPayment = { id: string; date: string; label: string; amount: number };
export type CustomerReceipt = {
  jobId: string; jobCode: string; customer: string; service: string; event: string;
  dates: string[]; base: number; extra: number; total: number; paid: number;
  balance: number; overpaid: number; historyTotal: number; historyDifference: number;
  payments: ReceiptPayment[]; receiptId: string; issuedAt: string;
};
type Numeric = number | string | null | undefined;
type JobRow = {
  id: string; job_code?: string | null; customer_name?: string | null;
  event_name?: string | null; service?: string | null; total_price?: Numeric;
  extra_fee?: Numeric; deposit?: Numeric; debt?: Numeric;
  customers?: { full_name?: string | null } | { full_name?: string | null }[] | null;
  job_days?: { shooting_date?: string | null }[] | null;
};
type PaymentRow = {
  id: string; amount?: Numeric; payment_date?: string | null; created_at?: string | null;
  payment_type?: string | null; method?: string | null;
};

const clean = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();
export function vnd(value: number) { return value.toLocaleString("vi-VN") + " đ"; }
export function dateVN(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return match ? match[3] + "/" + match[2] + "/" + match[1] : "Chưa có ngày";
}
export function issueTimeVN(iso: string) {
  return new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour12: false });
}
function integer(v: Numeric, label: string, signed = false) {
  const n = Number(v ?? 0);
  if (!Number.isSafeInteger(n) || (!signed && n < 0))
    throw new Error("Số tiền " + label + " không hợp lệ. Vui lòng kiểm tra Job.");
  return n;
}
function paymentLabel(p: PaymentRow, amount: number) {
  const combined = (clean(p.method) + " " + clean(p.payment_type)).toLowerCase();
  const hint = (clean(p.method) || clean(p.payment_type)).toLowerCase();
  if (amount < 0 || combined.includes("hoàn tiền") || combined.includes("refund")) return "Hoàn tiền";
  if (hint.includes("đặt cọc") || hint.includes("tiền cọc")) return "Đặt cọc";
  if (hint.includes("phát sinh")) return "Thu phát sinh";
  return "Thanh toán";
}
export function buildReceipt(job: JobRow, rows: PaymentRow[], receiptId: string, issuedAt: string): CustomerReceipt {
  const total = integer(job.total_price, "tổng hợp đồng");
  const extra = integer(job.extra_fee, "phát sinh");
  const paid = integer(job.deposit, "đã thu");
  if (extra > total) throw new Error("Phát sinh lớn hơn tổng tiền Job. Hãy đối soát trước khi xuất.");
  const rawDebt = total - paid;
  // Some older jobs store zero rather than negative debt on overpayment.
  if (job.debt != null && integer(job.debt, "công nợ", true) !== rawDebt
      && !(rawDebt < 0 && Number(job.debt) === 0)) {
    throw new Error("Công nợ Job không khớp tổng tiền trừ số đã thu. Hãy đối soát trước khi xuất.");
  }
  const seen = new Set<string>();
  const payments = rows.filter(row => {
    if (!row.id || seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  }).map(row => {
    let amount = integer(row.amount, "giao dịch", true);
    const label = paymentLabel(row, amount);
    if (label === "Hoàn tiền") amount = -Math.abs(amount);
    return { id: row.id, date: clean(row.payment_date || row.created_at?.slice(0, 10)), label, amount };
  }).sort((a,b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const historyTotal = payments.reduce((sum, p) => sum + p.amount, 0);
  if (!Number.isSafeInteger(historyTotal)) throw new Error("Tổng giao dịch không hợp lệ.");
  const relation = Array.isArray(job.customers) ? job.customers[0] : job.customers;
  const dates = [...new Set((job.job_days ?? []).map(d => clean(d.shooting_date)).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort();
  const jobCode=clean(job.job_code)||job.id;
  const customer=clean(job.customer_name)||clean(relation?.full_name)||"Khách hàng";
  const service=clean(job.service)||"Dịch vụ theo hợp đồng";
  const event=clean(job.event_name);
  if(jobCode.length>100||customer.length>160||event.length>160||service.length>240||dates.length>30)
    throw new Error("Thông tin Job quá dài để in rõ ràng. Vui lòng kiểm tra tên dịch vụ và ngày thực hiện.");
  return {
    jobId: job.id, jobCode, customer, service, event, dates, total, extra, base: total-extra, paid,
    balance: Math.max(0, rawDebt), overpaid: Math.max(0, -rawDebt),
    historyTotal, historyDifference: paid-historyTotal, payments, receiptId, issuedAt,
  };
}
export function receiptFingerprint(r: CustomerReceipt) {
  const {receiptId, issuedAt, ...content} = r;
  void receiptId; void issuedAt;
  return JSON.stringify(content);
}

// QR is generated entirely in the browser; no bank or job info sent to a QR service.
export const EMPTY_BANK: ReceiptBank = { bin:"", bankName:"", account:"", accountName:"" };
export function normalizeBank(v: ReceiptBank): ReceiptBank {
  return {bin: clean(v.bin), bankName: clean(v.bankName), account: clean(v.account).replace(/\s/g,""), accountName:clean(v.accountName)};
}
export function validBank(v: ReceiptBank) {
  const b = normalizeBank(v);
  return /^\d{6}$/.test(b.bin) && /^\d{3,19}$/.test(b.account) && b.bankName.length > 0
    && b.bankName.length <= 80 && b.accountName.length > 0 && b.accountName.length <= 100;
}
const BANK_KEY = "been_receipt_bank_v1";
export function readDeviceBank(): ReceiptBank {
  if (typeof window === "undefined") return {...EMPTY_BANK};
  try {
    const raw = JSON.parse(window.localStorage.getItem(BANK_KEY) || "{}");
    const b = normalizeBank({...EMPTY_BANK,...raw});
    return validBank(b) ? b : {...EMPTY_BANK};
  } catch { return {...EMPTY_BANK}; }
}
export function writeDeviceBank(bank: ReceiptBank | null) {
  if (!bank) window.localStorage.removeItem(BANK_KEY);
  else {
    const b = normalizeBank(bank);
    if (!validBank(b)) throw new Error("Vui lòng kiểm tra BIN (6 số), số tài khoản (3–19 số), ngân hàng và tên chủ tài khoản.");
    window.localStorage.setItem(BANK_KEY, JSON.stringify(b));
  }
}
const field = (id: string, value: string) => {
  if (!/^[\x20-\x7E]*$/.test(value) || value.length > 99) throw new Error("Dữ liệu QR vượt giới hạn.");
  return id + String(value.length).padStart(2,"0") + value;
};
export function crc16CCITT(text: string) {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(text)) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) crc = ((crc & 0x8000) ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4,"0");
}
export function transferDescription(jobCode: string) {
  const code = clean(jobCode).normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^A-Za-z0-9]/g,"").slice(0,22);
  return "TT " + (code || "BEEN");
}
export function vietQrPayload(bank: ReceiptBank, amount: number, purpose: string) {
  const b = normalizeBank(bank);
  if (!validBank(b)) throw new Error("Chưa cấu hình tài khoản nhận tiền hợp lệ.");
  if (!Number.isSafeInteger(amount) || amount <= 0 || String(amount).length > 13)
    throw new Error("Số tiền chuyển khoản không hợp lệ.");
  if (!/^[A-Za-z0-9 ]{1,25}$/.test(purpose)) throw new Error("Nội dung chuyển khoản không hợp lệ.");
  const beneficiary = field("00",b.bin) + field("01",b.account);
  const info = field("00","A000000727") + field("01",beneficiary) + field("02","QRIBFTTA");
  const payload = field("00","01") + field("01","12") + field("38",info) + field("53","704") +
    field("54",String(amount)) + field("58","VN") + field("62",field("08",purpose)) + "6304";
  return payload + crc16CCITT(payload);
}
