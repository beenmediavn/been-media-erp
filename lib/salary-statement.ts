import { salarySummary, salaryRecordTime, type SalaryLedger, type SalaryMode } from './salary-ledger';
import { formatDateVN } from './date-vn';
const money=(v:number)=>Number(v||0).toLocaleString('vi-VN')+' đ';
export function buildSalaryStatement(employee:{full_name:string;role:string},ledger:SalaryLedger,mode:SalaryMode,prefix=''){
 const summary=salarySummary(ledger,mode,prefix);
 const modeLabel=mode==='all'?'Tất cả (gồm thưởng / phạt)':'Chỉ lương Job (chưa tính thưởng / phạt)';
 const text=[
  '[BEEN MEDIA] BẢNG SAO KÊ LƯƠNG NHÂN SỰ',
  `Nhân sự: ${employee.full_name} (${employee.role})`,
  `Kỳ: ${prefix?'Tháng '+prefix:'Cộng dồn toàn bộ đến hiện tại'}`,
  `Chế độ: ${modeLabel}`,
  '',
  '1. TIỀN CÔNG GỐC JOB / HẬU KỲ:',
  ...summary.entries.map((e,i)=>`${i+1}. [${formatDateVN(e.date)}] ${e.title} (${e.role}): ${money(e.amount)} | Đã trả đích danh đến nay: ${money(e.paid)} | Chưa trả đích danh: ${money(e.remaining)}`),
  ...(!summary.entries.length?['Không có công trong kỳ.']:[]),
  'Lưu ý: trả chung, ứng, thưởng/phạt không phân bổ vào từng Job.',
  '',
  '2. CHI TIẾT THƯỞNG / PHẠT:',
  ...summary.transactions.filter(t=>t.kind==='adjustment').map(t=>`- [${formatDateVN(t.date)}] ${t.label}: ${t.amount>0?'+':''}${money(t.amount)} | ${t.note}${t.jobTitle?' | Job: '+t.jobTitle:''} | Người ghi nhận: ${t.actor}${t.createdAt?" | Ghi lúc: "+salaryRecordTime(t.createdAt):""}${t.raw.updated_by_name?" | Sửa gần nhất: "+t.raw.updated_by_name+" "+salaryRecordTime(t.raw.updated_at):""}${!t.eligible?' | Chưa đủ điều kiện':mode==='job'?' | Chưa tính (chỉ lương Job)':''}`),
  ...(!summary.transactions.some(t=>t.kind==='adjustment')?['Không có thưởng/phạt trong kỳ.']:[]),
  '',
  '3. CHI TIẾT ĐÃ ỨNG / THANH TOÁN:',
  ...summary.transactions.filter(t=>t.kind!=='adjustment').flatMap(t=>[
    `- [${formatDateVN(t.date)}] ${t.label}: ${money(t.amount)} | ${t.note} | Người ghi nhận: ${t.actor}${t.createdAt?" | Ghi lúc: "+salaryRecordTime(t.createdAt):""}${t.raw.updated_by_name?" | Sửa gần nhất: "+t.raw.updated_by_name+" "+salaryRecordTime(t.raw.updated_at):""}${!t.eligible?' | Chưa tính: ngày tương lai':''}`,
    ...(Array.isArray(t.raw.allocations)?t.raw.allocations.map((a:any)=>{const e=ledger.entries.find(e=>e.key===a.key);return `  Gắn với: ${e?e.title+' '+formatDateVN(e.date)+' ('+e.role+')':a.key} — ${money(a.amount)}`;}):[])
  ]),
  ...(!summary.transactions.some(t=>t.kind!=='adjustment')?['Không có ứng/thanh toán trong kỳ.']:[]),
  '',
  '4. TỔNG QUYẾT TOÁN:',
  ...(prefix?[`Số dư chuyển kỳ trước: ${money(summary.opening)}`]:[]),
  `(+) Lương Job: ${money(summary.job)}`,
  `(+) Lương hậu kỳ: ${money(summary.post)}`,
  `(+) Thưởng / phát sinh: ${money(summary.bonus)}${mode==='job'?' (chưa tính)':''}`,
  `(-) Phạt / khấu trừ: ${money(summary.penalty)}${mode==='job'?' (chưa tính)':''}`,
  `(-) Đã ứng: ${money(summary.advanced)}`,
  `(-) Đã trả: ${money(summary.paid)}`,
  ...(prefix?[`Biến động trong kỳ: ${money(summary.movement)}`]:[]),
  `${summary.balance<0?'SỐ DƯ ÂM CHUYỂN KỲ SAU':prefix?'CÒN PHẢI TRẢ CUỐI KỲ':'CÒN PHẢI TRẢ'}: ${money(summary.balance)}`,
  'Vui lòng đối soát và phản hồi Admin nếu có thắc mắc.'
 ].join('\n');
 return {summary,text};
}
