-- BEEN MEDIA: bảng lương minh bạch. Chạy một lần trước khi deploy bản mới.
-- Migration chỉ bổ sung cột, chỉ mục, hàm; không xóa/sửa/reset dòng dữ liệu cũ.
begin;
alter table public.finance_transactions add column if not exists source_type text;
alter table public.finance_transactions add column if not exists source_id uuid;
alter table public.salary_payments add column if not exists allocations jsonb not null default '[]'::jsonb;
alter table public.salary_payments add column if not exists request_id uuid;
alter table public.salary_advances add column if not exists request_id uuid;
create unique index if not exists salary_payment_request_unique on public.salary_payments(request_id) where request_id is not null;
create unique index if not exists salary_advance_request_clear_unique on public.salary_advances(request_id) where request_id is not null;

do $$
declare t text;
begin
 foreach t in array array['salary_payments','salary_advances','salary_adjustments'] loop
   execute format('alter table public.%I add column if not exists created_by_name text',t);
   execute format('alter table public.%I add column if not exists updated_by_name text',t);
   execute format('alter table public.%I add column if not exists updated_at timestamptz',t);
 end loop;
end $$;

alter table public.salary_adjustments add column if not exists request_id uuid;
create unique index if not exists salary_adjustment_request_clear_unique on public.salary_adjustments(request_id) where request_id is not null;
create or replace function public.record_salary_adjustment_clear(p_employee_id uuid,p_date date,p_type text,p_amount numeric,p_note text,p_actor text,p_request_id uuid)
returns uuid language plpgsql security invoker set search_path=public as $$
declare v_id uuid; v_today date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
 perform 1 from employees where id=p_employee_id for update;
 if not found then raise exception 'Nhân sự không tồn tại'; end if;
 select id into v_id from salary_adjustments where request_id=p_request_id and employee_id=p_employee_id;
 if v_id is not null then return v_id; end if;
 if p_request_id is null or p_date is null or p_date>v_today or p_amount is null or p_amount<>trunc(p_amount)
  or p_type is null or p_type not in ('bonus','penalty') or (p_type='bonus' and p_amount<=0) or (p_type='penalty' and p_amount>=0)
  or nullif(trim(p_note),'') is null then raise exception 'Phát sinh không hợp lệ'; end if;
 insert into salary_adjustments(employee_id,adjustment_date,adjustment_type,amount,note,created_by_name,request_id,received_by_studio)
 values(p_employee_id,p_date,p_type,p_amount,p_note,p_actor,p_request_id,false) returning id into v_id;
 return v_id;
end $$;

alter table public.salary_adjustments add column if not exists attendance_assignment_id uuid;
create unique index if not exists salary_clear_attendance_once on public.salary_adjustments(attendance_assignment_id) where attendance_assignment_id is not null;

create or replace function public.record_attendance_penalty_clear(p_assignment_id uuid,p_amount numeric,p_note text,p_actor text)
returns uuid language plpgsql security invoker set search_path=public as $$
declare v_emp uuid; v_job uuid; v_date date; v_start text; v_id uuid;
begin
 select a.employee_id,a.job_id,d.shooting_date,d.start_time into v_emp,v_job,v_date,v_start
 from job_assignments a join job_days d on d.id=a.job_day_id join jobs j on j.id=a.job_id
 where a.id=p_assignment_id and j.deleted_at is null and lower(coalesce(j.status,'')) !~ '(hủy|huỷ|cancel)';
 if v_emp is null then raise exception 'Không tìm thấy phân công'; end if;
 if ((v_date+coalesce(nullif(trim(v_start),'')::time,'00:00'::time)) at time zone 'Asia/Ho_Chi_Minh')>now() then raise exception 'Job chưa bắt đầu, không thể ghi phạt chấm công'; end if;
 perform 1 from employees where id=v_emp for update;
 if p_amount is null or p_amount<=0 or p_amount<>trunc(p_amount) or nullif(trim(p_note),'') is null then raise exception 'Số tiền/lý do không hợp lệ'; end if;
 if exists (select 1 from salary_adjustments where employee_id=v_emp and adjustment_type='penalty' and (attendance_assignment_id=p_assignment_id or (attendance_assignment_id is null and job_id=v_job and adjustment_date=v_date and note like '[Phạt Chấm công]%'))) then
   raise exception 'Đã có khoản phạt chấm công cho phân công này hoặc Job/ngày cũ. Kiểm tra bảng lương trước khi ghi thêm';
 end if;
 insert into salary_adjustments(employee_id,job_id,adjustment_date,adjustment_type,amount,note,received_by_studio,created_by_name,attendance_assignment_id)
 values(v_emp,v_job,v_date,'penalty',-p_amount,'[Phạt Chấm công] '||p_note,true,p_actor,p_assignment_id) returning id into v_id;
 update attendance_records set status='penalized' where assignment_id=p_assignment_id;
 return v_id;
end $$;

-- The same eligible work / deduplication and date rules as lib/salary-ledger.ts.
-- Job-only mode ignores ALL adjustments, not cash already paid/advanced.
create or replace function public.pay_salary_clear(
 p_employee_id uuid,p_amount numeric,p_note text,p_mode text,p_allocations jsonb,
 p_request_id uuid,p_expected_paid numeric,p_expected_balance numeric,p_actor text
) returns uuid language plpgsql security invoker set search_path=public as $$
declare
 payment_id uuid; v_today date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date;
 gross numeric; extra numeric; paid numeric; advanced numeric; v_balance numeric;
 item jsonb; available numeric; already numeric; job_ids uuid[]; post_job_ids uuid[];
begin
 perform 1 from employees where id=p_employee_id for update;
 if not found then raise exception 'Nhân sự không tồn tại'; end if;
 select id into payment_id from salary_payments where request_id=p_request_id and employee_id=p_employee_id;
 if payment_id is not null then return payment_id; end if;
 if p_request_id is null or p_amount is null or p_amount<=0 or p_amount<>trunc(p_amount)
    or p_mode is null or p_mode not in ('job','all') or p_allocations is null
    or jsonb_typeof(p_allocations)<>'array' or nullif(trim(p_note),'') is null
    or nullif(trim(p_actor),'') is null then raise exception 'Giao dịch không hợp lệ'; end if;

 with eligible as (
  select distinct on (a.job_id,a.job_day_id,a.employee_id,coalesce(a.role,''),coalesce(a.work_location_name,''),coalesce(a.work_location_address,''),d.start_time,d.end_time)
   a.id,a.job_id,coalesce(a.salary_amount,0) as amount
  from job_assignments a join jobs j on j.id=a.job_id join job_days d on d.id=a.job_day_id
  where a.employee_id=p_employee_id and j.deleted_at is null and lower(coalesce(j.status,'')) !~ '(hủy|huỷ|cancel)'
   and ((date_trunc('minute',d.shooting_date+coalesce(nullif(trim(d.end_time::text),'')::time,'23:59'::time))) at time zone 'Asia/Ho_Chi_Minh')<=now()
  order by a.job_id,a.job_day_id,a.employee_id,coalesce(a.role,''),coalesce(a.work_location_name,''),coalesce(a.work_location_address,''),d.start_time,d.end_time,a.id
 ) select coalesce(sum(amount),0),coalesce(array_agg(distinct job_id),array[]::uuid[]) into gross,job_ids from eligible;

 extra:=0;post_job_ids:=array[]::uuid[];
 if to_regclass('public.job_post_productions') is not null then
 select coalesce(sum(coalesce(p.actual_price,p.default_price,0)),0),coalesce(array_agg(distinct p.job_id),array[]::uuid[])
 into extra,post_job_ids from job_post_productions p join jobs j on j.id=p.job_id
 where p.assigned_user_id=p_employee_id and p.status='COMPLETED' and p.completed_at<=now() and j.deleted_at is null and lower(coalesce(j.status,'')) !~ '(hủy|huỷ|cancel)';
 end if;
 gross:=gross+extra;
 if p_mode='all' then
   select coalesce(sum(amount),0) into extra from salary_adjustments
    where employee_id=p_employee_id and adjustment_date<=v_today and (job_id is null or job_id=any(job_ids||post_job_ids));
   gross:=gross+extra;
 end if;
 select coalesce(sum(amount),0) into paid from salary_payments where employee_id=p_employee_id and (payment_date is null or payment_date<=v_today);
 select coalesce(sum(amount),0) into advanced from salary_advances where employee_id=p_employee_id and (advance_date is null or advance_date<=v_today);
 v_balance:=gross-paid-advanced;
 if p_expected_paid is distinct from paid or p_expected_balance is distinct from v_balance then
   raise exception 'Dữ liệu lương vừa thay đổi. Tải lại trang để đối soát';
 end if;
 if p_amount>greatest(v_balance,0) then raise exception 'Không được trả vượt số dư theo chế độ đã chọn'; end if;

 if jsonb_array_length(p_allocations)>0 then
   if (select sum((v->>'amount')::numeric) from jsonb_array_elements(p_allocations) v) is distinct from p_amount then raise exception 'Tổng phân bổ không khớp'; end if;
   if (select count(*)<>count(distinct v->>'key') from jsonb_array_elements(p_allocations) v) then raise exception 'Trùng khoản công'; end if;
   for item in select * from jsonb_array_elements(p_allocations) loop
     if item->>'amount' is null or (item->>'amount')::numeric<=0 then raise exception 'Số tiền không hợp lệ'; end if;
     available:=null;
     if item->>'key' like 'job:%' then
       select a.salary_amount into available from job_assignments a join jobs j on j.id=a.job_id join job_days d on d.id=a.job_day_id
       where a.id=split_part(item->>'key',':',2)::uuid and a.employee_id=p_employee_id and j.deleted_at is null and lower(coalesce(j.status,'')) !~ '(hủy|huỷ|cancel)'
       and ((date_trunc('minute',d.shooting_date+coalesce(nullif(trim(d.end_time::text),'')::time,'23:59'::time))) at time zone 'Asia/Ho_Chi_Minh')<=now();
     elsif item->>'key' like 'post:%' and to_regclass('public.job_post_productions') is not null then
       select coalesce(p.actual_price,p.default_price,0) into available from job_post_productions p join jobs j on j.id=p.job_id
       where p.id=split_part(item->>'key',':',2)::uuid and p.assigned_user_id=p_employee_id and p.status='COMPLETED' and p.completed_at<=now()
       and j.deleted_at is null and lower(coalesce(j.status,'')) !~ '(hủy|huỷ|cancel)';
     end if;
     select coalesce(sum((v->>'amount')::numeric),0) into already from salary_payments p cross join lateral jsonb_array_elements(p.allocations) v
       where p.employee_id=p_employee_id and (p.payment_date is null or p.payment_date<=v_today) and v->>'key'=item->>'key';
     if available is null or (item->>'amount')::numeric>greatest(available-already,0) then raise exception 'Công chưa đủ điều kiện hoặc đã trả đích danh. Tải lại trang'; end if;
   end loop;
 end if;
 -- Empty allocations explicitly mean general salary payment; never distribute FIFO.
 insert into salary_payments(employee_id,amount,payment_date,note,allocations,request_id,created_by_name)
 values(p_employee_id,p_amount,v_today,p_note||' ['||case when p_mode='all' then 'Tất cả' else 'Chỉ lương Job' end||']',p_allocations,p_request_id,p_actor)
 returning id into payment_id;
 insert into finance_transactions(transaction_date,transaction_type,amount,category,description,employee_id,source_type,source_id)
 values(v_today,'expense',p_amount,'Lương thợ',p_note,p_employee_id,'salary_payment',payment_id);
 return payment_id;
end $$;

create or replace function public.record_salary_advance_clear(p_employee_id uuid,p_amount numeric,p_note text,p_actor text,p_request_id uuid)
returns uuid language plpgsql security invoker set search_path=public as $$
declare v_id uuid; v_today date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
 perform 1 from employees where id=p_employee_id for update;
 if not found then raise exception 'Nhân sự không tồn tại'; end if;
 select id into v_id from salary_advances where request_id=p_request_id and employee_id=p_employee_id;
 if v_id is not null then return v_id; end if;
 if p_request_id is null or p_amount is null or p_amount<=0 or p_amount<>trunc(p_amount) or nullif(trim(p_note),'') is null then raise exception 'Khoản ứng không hợp lệ'; end if;
 insert into salary_advances(employee_id,amount,advance_date,note,created_by_name,request_id) values(p_employee_id,p_amount,v_today,p_note,p_actor,p_request_id) returning id into v_id;
 insert into finance_transactions(transaction_date,transaction_type,amount,category,description,employee_id,source_type,source_id) values(v_today,'expense',p_amount,'Ứng lương',p_note,p_employee_id,'salary_advance',v_id);
 return v_id;
end $$;

-- Edit/delete update the salary record and its typed finance mirror together.
-- Old unlinked finance entries are NOT guessed or modified (manual reconciliation).
create or replace function public.edit_salary_transaction_clear(p_kind text,p_id uuid,p_amount numeric,p_date date,p_note text,p_actor text)
returns void language plpgsql security invoker set search_path=public as $$
declare emp uuid; old_amount numeric; old_date date; linked jsonb; v_today date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
 if p_amount is null or p_amount=0 or p_amount<>trunc(p_amount) or p_date is null or p_date>v_today or nullif(trim(p_note),'') is null then raise exception 'Số tiền, ngày hoặc lý do không hợp lệ'; end if;
 if p_kind='adjustment' then
   select employee_id,amount,adjustment_date into emp,old_amount,old_date from salary_adjustments where id=p_id;
 elsif p_kind='advance' then
   select employee_id,amount,advance_date into emp,old_amount,old_date from salary_advances where id=p_id;
 elsif p_kind='payment' then
   select employee_id,amount,payment_date,allocations into emp,old_amount,old_date,linked from salary_payments where id=p_id;
 else raise exception 'Loại giao dịch không hợp lệ'; end if;
 if emp is null then raise exception 'Giao dịch không tồn tại'; end if;
 perform 1 from employees where id=emp for update;
 if p_kind='adjustment' then
   if sign(p_amount)<>sign(old_amount) then raise exception 'Không được đổi chiều thưởng/phạt. Xóa giao dịch sai và tạo lại'; end if;
   update salary_adjustments set amount=p_amount,adjustment_date=p_date,note=p_note,updated_by_name=p_actor,updated_at=now() where id=p_id;
 elsif p_kind='advance' then
   if p_amount<=0 then raise exception 'Số tiền phải lớn hơn 0'; end if;
   update salary_advances set amount=p_amount,advance_date=p_date,note=p_note,updated_by_name=p_actor,updated_at=now() where id=p_id;
   update finance_transactions set amount=p_amount,transaction_date=p_date,description=p_note where source_type='salary_advance' and source_id=p_id;
 elsif p_kind='payment' then
   if p_amount<=0 then raise exception 'Số tiền phải lớn hơn 0'; end if;
   if jsonb_array_length(coalesce(linked,'[]'))>0 and p_amount<>old_amount then
     raise exception 'Khoản đã gắn Job: chỉ sửa ngày/ghi chú. Muốn sửa số tiền, xóa giao dịch sai rồi trả đích danh lại';
   end if;
   update salary_payments set amount=p_amount,payment_date=p_date,note=p_note,updated_by_name=p_actor,updated_at=now() where id=p_id;
   update finance_transactions set amount=p_amount,transaction_date=p_date,description=p_note where source_type='salary_payment' and source_id=p_id;
 end if;
end $$;

create or replace function public.delete_salary_transaction_clear(p_kind text,p_id uuid)
returns void language plpgsql security invoker set search_path=public as $$
declare emp uuid; attendance_id uuid;
begin
 if p_kind='adjustment' then select employee_id,attendance_assignment_id into emp,attendance_id from salary_adjustments where id=p_id;
 elsif p_kind='advance' then select employee_id into emp from salary_advances where id=p_id;
 elsif p_kind='payment' then select employee_id into emp from salary_payments where id=p_id;
 else raise exception 'Loại giao dịch không hợp lệ'; end if;
 if emp is null then raise exception 'Giao dịch không tồn tại'; end if;
 perform 1 from employees where id=emp for update;
 if p_kind='adjustment' then
   delete from salary_adjustments where id=p_id;
   if attendance_id is not null then
     update attendance_records set status=case when check_out_at is not null then 'checked_out' when check_in_customer_url is not null then 'customer_photo_done' when check_in_at is not null and coalesce(late_minutes,0)>0 then 'checked_in_late' when check_in_at is not null then 'checked_in' else 'not_checked_in' end
       where assignment_id=attendance_id and status='penalized';
   end if;
 elsif p_kind='advance' then
   delete from finance_transactions where source_type='salary_advance' and source_id=p_id;
   delete from salary_advances where id=p_id;
 elsif p_kind='payment' then
   delete from finance_transactions where source_type='salary_payment' and source_id=p_id;
   delete from salary_payments where id=p_id;
 end if;
end $$;
-- Send the complete snapshot through the existing private chat system. Never
-- use a group room or a guessed recipient schema. Saving the text is atomic.
create or replace function public.send_salary_statement_clear(p_actor_id text,p_actor_name text,p_employee_id uuid,p_content text)
returns uuid language plpgsql security invoker set search_path=public as $$
declare v_room uuid; v_message uuid; v_employee_name text; v_role text;
begin
 select full_name,role into v_employee_name,v_role from employees where id=p_employee_id for update;
 if not found or p_actor_id=p_employee_id::text or nullif(trim(p_content),'') is null or nullif(trim(p_actor_name),'') is null then raise exception 'Không thể gửi sao kê'; end if;
 select r.id into v_room from chat_rooms r
 where r.room_type='private' and r.deleted_at is null
 and not(p_actor_id=any(coalesce(r.hidden_for,array[]::text[]))) and not(p_employee_id::text=any(coalesce(r.hidden_for,array[]::text[])))
 and exists(select 1 from chat_members m where m.room_id=r.id and m.user_id=p_actor_id)
 and exists(select 1 from chat_members m where m.room_id=r.id and m.user_id=p_employee_id::text)
 and (select count(*) from chat_members m where m.room_id=r.id)=2
 order by r.updated_at desc limit 1;
 if v_room is null then
   insert into chat_rooms(name,room_type,created_by) values(v_employee_name,'private',p_actor_id) returning id into v_room;
   insert into chat_members(room_id,user_id,display_name,role) values
    (v_room,p_actor_id,p_actor_name,'admin'),(v_room,p_employee_id::text,v_employee_name,v_role);
 end if;
 insert into chat_messages(room_id,sender_id,sender_name,content) values(v_room,p_actor_id,p_actor_name,p_content) returning id into v_message;
 update chat_rooms set updated_at=now() where id=v_room;
 return v_message;
end $$;
notify pgrst,'reload schema';
commit;
