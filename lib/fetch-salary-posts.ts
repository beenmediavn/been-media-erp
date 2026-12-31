import { fetchAll } from './fetch-all';
import { supabase } from './supabase';
// The original ERP treats post-production as an optional module. Only a
// confirmed missing table is optional; connection/permission errors must surface.
export async function fetchSalaryPosts(employeeId?:string){
 let q=supabase.from('job_post_productions').select('*,jobs(id,event_name,customer_name,status,deleted_at)');
 if(employeeId)q=q.eq('assigned_user_id',employeeId);
 const r=await fetchAll(q);
 if(r.error&&['PGRST205','42P01'].includes(r.error.code)&&String(r.error.message||'').includes('job_post_productions'))return {data:[],error:null};
 return r;
}
