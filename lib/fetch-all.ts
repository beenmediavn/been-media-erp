// Supabase REST defaults to 1,000 rows; accounting must include older pages.
export async function fetchAll(query: any): Promise<{data:any[];error:any}> {
  const rows:any[]=[];
  const ordered=query.order('id',{ascending:true});
  for(let offset=0;;offset+=1000){
    const {data,error}=await ordered.range(offset,offset+999);
    if(error) return {data:[],error};
    rows.push(...(data||[]));
    if(!data||data.length<1000) return {data:rows,error:null};
  }
}
