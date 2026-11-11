const ts=require('typescript');const fs=require('fs');const Module=require('module');const assert=require('node:assert/strict');
const cache={};function load(path){if(cache[path])return cache[path].exports;const m=new Module(path,module);cache[path]=m;m.filename=path;m.paths=module.paths;m.require=(p)=>p.startsWith('./')?load(require('path').resolve(require('path').dirname(path),p+'.ts')):require(p);m._compile(ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,path);return m.exports;}
const {salaryLedger,assignmentCompleted,paymentAllocations,vnToday}=load(require('path').resolve('lib/salary-ledger.ts'));const {contactIsVisible}=load(require('path').resolve('lib/workerAccess.ts'));
const now=Date.parse('2026-11-10T12:00:00+07:00');const job=(id,date,amount=1000000,extra={})=>({id,job_id:id,job_day_id:id,employee_id:'e',role:'Thợ chụp',salary_amount:amount,jobs:{event_name:id,status:'Đã hoàn thành'},job_days:{shooting_date:date,start_time:'06:00:00',end_time:'11:00:00'},...extra});
const jobs=[job('sep','2026-09-10',3000000),job('oct','2026-10-10',3000000),job('nov','2026-11-09'),job('future','2026-11-12'),job('zero','2026-11-01',0)];
assert.equal(assignmentCompleted(jobs[3],now),false,'future completed parent cannot generate wages');
let l=salaryLedger('e',jobs,[],[],[],[],now);assert.equal(l.remaining,7000000);assert.equal(l.upcoming.length,1);
const targeted={id:'pay',employee_id:'e',amount:1000000,payment_date:'2026-11-10',allocations:[{key:'job:nov',amount:1000000}]};
l=salaryLedger('e',jobs,[],[],[],[targeted],now);assert.equal(l.entries.find(e=>e.id==='nov').remaining,0);assert.equal(l.entries.find(e=>e.id==='sep').remaining,3000000,'paying Nov must not pay Sep');
const old={id:'old',employee_id:'e',amount:4000000,payment_date:'2026-11-10'};
l=salaryLedger('e',jobs,[],[],[],[old,targeted],now);assert.equal(l.entries.find(e=>e.id==='sep').remaining,0);assert.equal(l.entries.find(e=>e.id==='oct').remaining,2000000);assert.equal(l.remaining,2000000);
assert.deepEqual(paymentAllocations(l.entries,500000),[{key:'job:oct',amount:500000}]);
const penalty={id:'penalty',employee_id:'e',job_id:'sep',amount:-100000,adjustment_date:'2026-09-10'};
l=salaryLedger('e',[...jobs,job('sep2','2026-09-11',1000000,{job_id:'sep'})],[],[penalty],[],[],now);assert.equal(l.earned,7900000,'job penalty once across sessions');assert.equal(l.remaining,l.entries.reduce((s,e)=>s+e.remaining,0));
l=salaryLedger('e',jobs,[],[],[{employee_id:'e',amount:8000000}],[],now);assert.equal(l.balance,-1000000);assert.equal(l.remaining,0);assert.equal(l.overpaid,1000000);
l=salaryLedger('e',[...jobs,jobs[0]],[],[],[],[],now);assert.equal(l.remaining,7000000,'duplicate assignments do not double wages');
assert.equal(salaryLedger('other',jobs,[],[],[],[],now).remaining,0);
assert.equal(salaryLedger('e',[job('deleted','2026-10-01',100,{jobs:{deleted_at:'yes'}})],[],[],[],[],now).remaining,0);
assert.equal(salaryLedger('e',[job('cancel','2026-10-01',100,{jobs:{status:'Đã hủy'}})],[],[],[],[],now).remaining,0);
assert.equal(vnToday(new Date('2026-10-31T18:00:00Z')),'2026-11-01');
for(const [date,time] of [['2026-12-01','06:00:00'],['2027-01-01','12:30:00']]){const start=Date.parse(`${date}T${time}+07:00`);assert.equal(contactIsVisible({},date,time,undefined,start-48*3600000-1),false);assert.equal(contactIsVisible({},date,time,undefined,start-48*3600000),true);assert.equal(contactIsVisible({contact_visible:false},date,time,undefined,start-1000),true);assert.equal(contactIsVisible({contact_visible:true},date,time,undefined,start-99*3600000),true);}
assert.equal(contactIsVisible({},'bad','06:00'),false);
assert.equal(contactIsVisible({},'2026-12-01','06:00:00',undefined,now),false,'null flag cannot reveal far future number');
console.log('PASS: salary carryover, explicit/legacy allocation, partial payment, penalties once, future/deleted/cancelled/duplicate jobs, credit carryover, zero wages, ownership, 48-hour boundary, month/year crossing and VN timezone.');
