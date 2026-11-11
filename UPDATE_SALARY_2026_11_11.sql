-- Additive migration. No existing salary/job/customer rows are deleted or reset.
begin;
alter table public.finance_transactions add column if not exists source_type text;
alter table public.finance_transactions add column if not exists source_id uuid;
alter table public.salary_payments add column if not exists allocations jsonb not null default '[]'::jsonb;
alter table public.salary_payments add column if not exists request_id uuid;
create unique index if not exists salary_payment_request_unique on public.salary_payments(request_id) where request_id is not null;

create or replace function public.pay_salary_allocated(
 p_employee_id uuid, p_amount numeric, p_payment_date date, p_note text,
 p_allocations jsonb, p_request_id uuid, p_expected_paid numeric
) returns uuid language plpgsql security invoker set search_path=public as $$
declare payment_id uuid; item jsonb; available numeric; existing numeric; eligible boolean;
begin
 perform 1 from employees where id=p_employee_id for update;
 if not found then raise exception 'Nhân sự không tồn tại'; end if;
 select id into payment_id from salary_payments where request_id=p_request_id;
 if payment_id is not null then return payment_id; end if;
 if p_amount<=0 or p_amount is null or jsonb_typeof(p_allocations)<>'array' or jsonb_array_length(p_allocations)=0 then raise exception 'Khoản thanh toán không hợp lệ'; end if;
 select coalesce(sum(amount),0) into existing from salary_payments where employee_id=p_employee_id;
 if existing<>p_expected_paid then raise exception 'Lương vừa được thanh toán ở phiên khác. Tải lại trang để đối soát'; end if;
 if (select sum((v->>'amount')::numeric) from jsonb_array_elements(p_allocations) v)<>p_amount then raise exception 'Tổng phân bổ không khớp'; end if;
 if (select count(*)<>count(distinct v->>'key') from jsonb_array_elements(p_allocations) v) then raise exception 'Trùng khoản công'; end if;
 for item in select * from jsonb_array_elements(p_allocations) loop
   available:=null; eligible:=false;
   if (item->>'amount')::numeric<=0 then raise exception 'Số tiền không hợp lệ'; end if;
   if item->>'key' like 'job:%' then
     select a.salary_amount, j.deleted_at is null and lower(coalesce(j.status,'')) !~ '(hủy|huỷ|cancel)' and ((d.shooting_date+coalesce(d.end_time,'23:59'::time)) at time zone 'Asia/Ho_Chi_Minh')<=now()
     into available,eligible from job_assignments a join job_days d on d.id=a.job_day_id join jobs j on j.id=a.job_id where a.id=split_part(item->>'key',':',2)::uuid and a.employee_id=p_employee_id;
   elsif item->>'key' like 'post:%' then
     -- Optional post-production module is inspected only when used.
     execute 'select coalesce(p.actual_price,p.default_price,0), p.status=''COMPLETED'' and p.completed_at<=now() and j.deleted_at is null from job_post_productions p join jobs j on j.id=p.job_id where p.id=$1 and p.assigned_user_id=$2'
     into available,eligible using split_part(item->>'key',':',2)::uuid,p_employee_id;
   elsif item->>'key' like 'adjustment:%' then
     select a.amount,a.adjustment_date<=current_date and (a.job_id is null or exists(select 1 from job_assignments ja join job_days d on d.id=ja.job_day_id join jobs j on j.id=ja.job_id where ja.job_id=a.job_id and ja.employee_id=p_employee_id and j.deleted_at is null and ((d.shooting_date+coalesce(d.end_time,'23:59'::time)) at time zone 'Asia/Ho_Chi_Minh')<=now())) into available,eligible from salary_adjustments a where a.id=split_part(item->>'key',':',2)::uuid and a.employee_id=p_employee_id;
   end if;
   select coalesce(sum((v->>'amount')::numeric),0) into existing from salary_payments p cross join lateral jsonb_array_elements(p.allocations) v where p.employee_id=p_employee_id and v->>'key'=item->>'key';
   if not coalesce(eligible,false) or available is null or (item->>'amount')::numeric>greatest(available-existing,0) then raise exception 'Công chưa đủ điều kiện hoặc đã được trả. Tải lại trang'; end if;
 end loop;
 insert into salary_payments(employee_id,amount,payment_date,note,allocations,request_id) values(p_employee_id,p_amount,p_payment_date,p_note,p_allocations,p_request_id) returning id into payment_id;
 insert into finance_transactions(transaction_date,transaction_type,amount,category,description,employee_id,source_type,source_id) values(p_payment_date,'expense',p_amount,'Lương thợ',p_note,p_employee_id,'salary_payment',payment_id);
 return payment_id;
end $$;
commit;
-- Existing contact_visible=true may be an old default OR a deliberate admin override.
-- Do not bulk-reset it. Review future visible assignments in the existing admin UI.
