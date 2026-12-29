const {test}=require("node:test");
const assert=require("node:assert/strict");
const {buildReceipt,crc16CCITT,vietQrPayload,transferDescription,validBank,receiptFingerprint}=require("../lib/customer-receipt.ts");
const sample={id:"test-job",job_code:"JOB001",customer_name:"Khách thử",event_name:"Cưới",service:"Quay chụp",total_price:11000000,extra_fee:1000000,deposit:2000000,debt:9000000,job_days:[{shooting_date:"2027-03-28"},{shooting_date:"2027-03-27"},{shooting_date:"2027-03-27"}],note:"PRIVATE SALARY",job_assignments:[{salary_amount:500000}]};
const payments=[{id:"a",amount:1000000,payment_date:"2026-12-29",method:"Đặt cọc",note:"PRIVATE"},{id:"b",amount:1000000,payment_date:"2027-01-01",method:"Thanh toán thêm",payment_type:"Đặt cọc"}];
const identity=["PT-TEST","2026-12-29T00:00:00Z"];
const bank={bin:"970403",account:"001100123456789",bankName:"Ngân hàng thử",accountName:"TAI KHOAN GOI THU"};
test("total_price already includes extras; no private job/payment fields exported",()=>{
  const r=buildReceipt(sample,payments,...identity);
  assert.equal(r.base,10000000);assert.equal(r.total,11000000);assert.equal(r.paid,2000000);assert.equal(r.balance,9000000);
  assert.equal(r.historyDifference,0);
  assert.deepEqual(r.dates,["2027-03-27","2027-03-28"]);
  assert.equal(r.payments[0].label,"Đặt cọc");
  assert.equal(r.payments[1].label,"Thanh toán");
  assert.ok(!JSON.stringify(r).includes("PRIVATE"));
  assert.ok(!JSON.stringify(r).includes("salary_amount"));
});
test("overpaid, fully paid, mismatch, refund and duplicate rows",()=>{
  let r=buildReceipt({...sample,deposit:12000000,debt:-1000000},payments,...identity);
  assert.equal(r.balance,0);assert.equal(r.overpaid,1000000);
  r=buildReceipt({...sample,deposit:11000000,debt:0},payments,...identity);
  assert.equal(r.balance,0);
  r=buildReceipt(sample,[...payments,payments[0],{id:"c",amount:200000,payment_type:"Hoàn tiền"}],...identity);
  assert.equal(r.historyTotal,1800000);assert.equal(r.historyDifference,200000);assert.equal(r.payments.length,3);
  assert.throws(()=>buildReceipt({...sample,debt:123},payments,...identity),/Công nợ/);
  assert.throws(()=>buildReceipt({...sample,total_price:-100},payments,...identity),/không hợp lệ/);
});
test("VietQR CRC reference and exact amount/no customer name",()=>{
  assert.equal(crc16CCITT("123456789"),"29B1");
  const payload=vietQrPayload(bank,9000000,transferDescription("JOB001"));
  assert.ok(payload.startsWith("00020101021238"));
  assert.ok(payload.includes("0006970403"));
  assert.ok(payload.includes("0115001100123456789"));
  assert.ok(payload.includes("54079000000"));
  assert.ok(payload.includes("5802VN"));
  assert.ok(payload.includes("TT JOB001"));
  assert.equal(payload.slice(-4),crc16CCITT(payload.slice(0,-4)));
  assert.equal(validBank({...bank,bin:"bad"}),false);
  assert.throws(()=>vietQrPayload(bank,0,"TT JOB001"));
});
test("receipt fingerprint detects edits but ignores issue identity",()=>{
  const a=buildReceipt(sample,payments,...identity);
  assert.equal(receiptFingerprint(a),receiptFingerprint(buildReceipt(sample,payments,"different","2027-01-01T00:00:00Z")));
  assert.notEqual(receiptFingerprint(a),receiptFingerprint(buildReceipt({...sample,deposit:2100000,debt:8900000},payments,...identity)));
});
