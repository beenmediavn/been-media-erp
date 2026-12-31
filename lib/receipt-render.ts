import { dateVN, issueTimeVN, vnd, validBank, transferDescription, vietQrPayload, type ReceiptBank, type CustomerReceipt } from "./customer-receipt";

const W = 620, H = 877, SCALE = 2, M = 38, RIGHT = W - M, MAX_Y = 790;
const ink = "#172538", muted = "#5c6b7e", gold = "#b58b43", teal = "#036b61", light = "#f1f5f5", border = "#d6e0e0";
const font = (size:number, weight=400) => weight + " " + size + "px Arial, sans-serif";

type Page = {canvas:HTMLCanvasElement; ctx:CanvasRenderingContext2D};
export function canvasPage():Page {
  const canvas=document.createElement("canvas");
  canvas.width=W*SCALE; canvas.height=H*SCALE;
  const ctx=canvas.getContext("2d");
  if(!ctx) throw new Error("Trình duyệt không hỗ trợ xuất ảnh.");
  ctx.scale(SCALE,SCALE);
  ctx.fillStyle="#fff";ctx.fillRect(0,0,W,H);
  ctx.textBaseline="alphabetic";
  return {canvas,ctx};
}
function text(ctx:CanvasRenderingContext2D, value:string, x:number,y:number, size=12, color=ink, weight=400, align:CanvasTextAlign="left") {
  ctx.fillStyle=color;ctx.font=font(size,weight);ctx.textAlign=align;ctx.fillText(value,x,y);ctx.textAlign="left";
}
function wrap(ctx:CanvasRenderingContext2D, value:string, x:number,y:number, maxWidth:number,size=12,color=ink,weight=400,lineHeight=size+5) {
  ctx.font=font(size,weight);let line="";
  // Split even unbroken strings rather than truncating customer names / references.
  const lines:string[]=[];
  for(const word of value.split(/\s+/)){
    if(ctx.measureText((line ? line+" " : "")+word).width<=maxWidth){line+=(line?" ":"")+word;continue;}
    if(line)lines.push(line);
    line="";
    for(const letter of Array.from(word)){
      if(ctx.measureText(line+letter).width>maxWidth && line){lines.push(line);line="";}
      line+=letter;
    }
  }
  if(line || !lines.length)lines.push(line);
  for(const row of lines){text(ctx,row,x,y,size,color,weight);y+=lineHeight;}
  return y;
}
function line(ctx:CanvasRenderingContext2D,y:number) {
  ctx.strokeStyle=border;ctx.lineWidth=0.8;ctx.beginPath();ctx.moveTo(M,y);ctx.lineTo(RIGHT,y);ctx.stroke();
}
function rect(ctx:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,fill:string){
  ctx.fillStyle=fill;ctx.fillRect(x,y,w,h);
}
function fitText(ctx:CanvasRenderingContext2D,value:string,x:number,y:number,width:number,size=12,weight=600,color=ink,align:CanvasTextAlign="left"){
  while(size>8){ctx.font=font(size,weight);if(ctx.measureText(value).width<=width)break;size-=0.5;}
  text(ctx,value,x,y,size,color,weight,align);
}
function customerInfo(ctx:CanvasRenderingContext2D,label:string,value:string,y:number) {
  text(ctx,label,M,y,10,muted,600);
  return wrap(ctx,value,M+118,y,RIGHT-M-118,12,ink,600,15)+3;
}
async function optionalLogo(src:string) {
  if(!/^data:image\/(png|jpeg|webp);base64,/i.test(src))return null;
  try{
    const image=new Image();image.src=src;await image.decode();return image;
  }catch{return null;}
}
async function qrImage(r:CustomerReceipt, bank:ReceiptBank) {
  if(!validBank(bank)||r.balance<=0)return null;
  const qrcode=await import("qrcode");
  return await qrcode.toCanvas(vietQrPayload(bank,r.balance,transferDescription(r.jobCode)),{width:512,margin:4,errorCorrectionLevel:"M"});
}
export async function renderReceiptPages(r:CustomerReceipt,bank:ReceiptBank,logoSrc=""):Promise<HTMLCanvasElement[]> {
  await document.fonts.ready;
  const [logo,qr]=await Promise.all([optionalLogo(logoSrc),qrImage(r,bank)]);
  const pages:Page[]=[];
  let page:Page, ctx:CanvasRenderingContext2D, y=0;
  function nextPage(continued=false) {
    page=canvasPage();ctx=page.ctx;pages.push(page);
    rect(ctx,0,0,W,8,teal);rect(ctx,M,30,3,47,gold);
    if(logo && !continued){
      const scale=Math.min(56/logo.width,46/logo.height);
      ctx.drawImage(logo,M+13,32+(46-logo.height*scale)/2,logo.width*scale,logo.height*scale);
    }
    const left=M+(logo&&!continued?79:13);
    text(ctx,"BEEN MEDIA",left,50,23,ink,800);
    wrap(ctx,"CÔNG TY TNHH TRUYỀN THÔNG QUẢNG CÁO & TỔ CHỨC SỰ KIỆN BEEN MEDIA",left,66,RIGHT-left-96,9,muted,600,11);
    text(ctx,"been.com.vn",RIGHT,49,10,teal,600,"right");
    if(continued){
      text(ctx,"PHIẾU THANH TOÁN DỊCH VỤ",M,111,18,ink,800);
      text(ctx,r.receiptId,RIGHT,111,10,muted,400,"right");
      line(ctx,123);y=146;
    }else{line(ctx,88);y=110;}
  }
  function ensure(h:number){if(y+h>MAX_Y)nextPage(true);}
  function amountRow(label:string,value:number,highlight=false,color=ink){
    ensure(25);
    if(highlight)rect(ctx,M,y-16,RIGHT-M,25,light);
    text(ctx,label,M+8,y,12,color,highlight?700:400);
    fitText(ctx,vnd(value),RIGHT-8,y,180,13,700,color,"right");
    y+=25;
  }
  function section(label:string){
    ensure(36);text(ctx,label,M,y,12,teal,800);line(ctx,y+7);y+=21;
  }
  function paymentHead(){
    ensure(44);rect(ctx,M,y-16,RIGHT-M,28,light);
    text(ctx,"NGÀY THU",M+8,y,10,muted,700);
    text(ctx,"NỘI DUNG",M+117,y,10,muted,700);
    text(ctx,"SỐ TIỀN",RIGHT-8,y,10,muted,700,"right");y+=24;
  }
  nextPage();
  text(ctx!,"PHIẾU THANH TOÁN DỊCH VỤ",M,y,21,ink,800);y+=20;
  text(ctx!,r.receiptId,M,y,10,muted,600);
  text(ctx!,issueTimeVN(r.issuedAt),RIGHT,y,10,muted,400,"right");y+=23;
  y=customerInfo(ctx!,"KHÁCH HÀNG",r.customer,y);
  y=customerInfo(ctx!,"MÃ JOB",r.jobCode,y);
  if(r.event && r.event!==r.customer) y=customerInfo(ctx!,"SỰ KIỆN",r.event,y);
  y=customerInfo(ctx!,"DỊCH VỤ",r.service,y);
  y=customerInfo(ctx!,"NGÀY THỰC HIỆN",r.dates.length?r.dates.map(dateVN).join(", "):"Chưa cập nhật",y);
  y+=6;
  section("CHI TIẾT THANH TOÁN");
  amountRow("Giá trị dịch vụ",r.base);
  if(r.extra>0)amountRow("Phát sinh",r.extra);
  amountRow("Tổng giá trị hợp đồng",r.total,true);
  amountRow("Đã đặt cọc / thanh toán",r.paid,false,teal);
  if(r.overpaid>0)amountRow("Thanh toán thừa",r.overpaid,true,teal);
  ensure(63);
  rect(ctx!,M,y-12,RIGHT-M,55,r.balance>0?"#fdf5e8":"#edf8f3");
  text(ctx!,r.balance>0?"CÒN PHẢI THANH TOÁN":r.overpaid>0?"KHÔNG CÒN NỢ":"ĐÃ THANH TOÁN ĐỦ",M+12,y+7,10,r.balance>0?"#94611e":teal,800);
  fitText(ctx!,vnd(r.balance),RIGHT-12,y+25,RIGHT-M-24,25,800,r.balance>0?"#9b571e":teal,"right");y+=65;
  if(qr){
    ensure(145);
    text(ctx!,"CHUYỂN KHOẢN",M,y,12,teal,800);y+=10;
    const top=y;
    ctx!.imageSmoothingEnabled=false;ctx!.drawImage(qr,M,top,116,116);ctx!.imageSmoothingEnabled=true;
    let by=top+15;
    by=wrap(ctx!,bank.bankName,M+132,by,RIGHT-M-132,12,ink,700,15);
    by=wrap(ctx!,"Chủ tài khoản: "+bank.accountName,M+132,by+4,RIGHT-M-132,11,ink,500,15);
    by=wrap(ctx!,"Số TK: "+bank.account,M+132,by+3,RIGHT-M-132,12,ink,700,16);
    by=wrap(ctx!,"Nội dung: "+transferDescription(r.jobCode),M+132,by+3,RIGHT-M-132,11,muted,400,15);
    by=wrap(ctx!,"Kiểm tra tên người nhận và số tiền trước khi chuyển.",M+132,by+4,RIGHT-M-132,10,muted,400,14);
    y=Math.max(top+120,by)+8;
  }
  section("LỊCH SỬ THANH TOÁN");
  if(!r.payments.length){
    ensure(30);y=wrap(ctx!,"Chưa có giao dịch chi tiết được ghi nhận.",M,y,RIGHT-M,11,muted,400,15)+7;
  } else {
    paymentHead();
    for(const row of r.payments){
      if(y+25>MAX_Y){nextPage(true);paymentHead();}
      text(ctx!,dateVN(row.date),M+8,y,11,ink);
      text(ctx!,row.label,M+117,y,11,ink);
      fitText(ctx!,vnd(row.amount),RIGHT-8,y,175,12,600,row.amount<0?"#9b571e":ink,"right");
      line(ctx!,y+7);y+=23;
    }
  }
  ensure(30);amountRow("Tổng giao dịch đã ghi nhận",r.historyTotal,true);
  if(r.historyDifference!==0){
    ensure(60);y=wrap(ctx!,"Lưu ý: Lịch sử giao dịch chênh "+vnd(Math.abs(r.historyDifference))+" so với số đã thu theo Job. Số dư trên phiếu căn cứ giá trị tổng hợp của Job.",M,y,RIGHT-M,10,"#94611e",500,14)+10;
  }
  ensure(42);y+=4;
  text(ctx!,"Cảm ơn quý khách đã tin tưởng và lựa chọn BEEN MEDIA!",M,y,11,teal,600);
  y+=16;text(ctx!,"Phiếu đối soát thanh toán dịch vụ – không phải hóa đơn điện tử VAT.",M,y,9,muted);
  return pages.map((p,index)=>{
    line(p.ctx,817);
    text(p.ctx,"BEEN MEDIA • "+r.receiptId,M,838,9,muted);
    text(p.ctx,"Trang "+(index+1)+"/"+pages.length,RIGHT,838,9,muted,400,"right");
    return p.canvas;
  });
}
export function jpegBlob(page:HTMLCanvasElement):Promise<Blob> {
  return new Promise((resolve,reject)=>page.toBlob(blob=>blob?resolve(blob):reject(new Error("Không tạo được ảnh JPG.")),"image/jpeg",0.95));
}
export async function pdfBlob(pages:HTMLCanvasElement[]) {
  const {jsPDF}=await import("jspdf");
  const pdf=new jsPDF({unit:"mm",format:"a4",orientation:"portrait",compress:true});
  for(let i=0;i<pages.length;i++){
    if(i)pdf.addPage("a4","portrait");
    pdf.addImage(pages[i].toDataURL("image/jpeg",0.96),"JPEG",0,0,210,297);
  }
  return pdf.output("blob");
}
export function downloadBlob(blob:Blob,name:string){
  const url=URL.createObjectURL(blob);
  const a=document.createElement("a");a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();
  // Do not revoke immediately: mobile browsers may still be receiving the file.
  window.setTimeout(()=>URL.revokeObjectURL(url),60000);
}
export async function printPages(popup:Window,pages:HTMLCanvasElement[]){
  const doc=popup.document;
  doc.open();doc.write('<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Phiếu thanh toán BEEN MEDIA</title><style>@page{size:A4;margin:0}html,body{margin:0;padding:0}img{display:block;width:210mm;height:297mm;page-break-after:always;break-after:page}img:last-child{page-break-after:auto;break-after:auto}@media screen{body{background:#ddd}img{max-width:100%;height:auto;margin:0 auto 12px}}</style></head><body></body></html>');doc.close();
  await Promise.all(pages.map(async page=>{
    const image=doc.createElement("img");image.src=page.toDataURL("image/jpeg",0.96);doc.body.appendChild(image);
    await image.decode();
  }));
  popup.focus();popup.print();
}
