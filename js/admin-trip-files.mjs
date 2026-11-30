export function initAdminTripFiles({supabase, el, say, loadPeople}) {
  // Export the selected trip from the already loaded, admin-authorized participant register.
  const importTools=()=>import('../trip-files.mjs');
  async function exportTrip(format){
   const trip=Number(el('trip').value),label=el('trip').selectedOptions[0]?.textContent;
   if(!trip){say('Välj en resa.',true);return}
   try{
    const [people,counts]=await Promise.all([supabase.rpc('ldv_v3_export_trip',{p_trip:trip}),supabase.rpc('ldv_admin_trip_counts',{p_trip_id:trip})]);
    if(people.error||counts.error)throw people.error||counts.error;
    if(trip!==Number(el('trip').value))return;
    const totals=new Map(counts.data.map(row=>[row.person_id,row.previous_trips]));
    const columns=['person_id','förnamn','efternamn','smeknamn','e-post','telefon','presentation','tidigare_resor','vald_resa'];
    const matrix=[columns,...people.data.map(p=>[p.person_id,p.first_name,p.last_name,p.nickname,p.email,p.phone,p.who_is_who,totals.get(p.person_id)??'',label])];
    const name='LDV-'+label.replace(/[^a-zA-Z0-9åäöÅÄÖ]+/g,'-')+'-deltagare';
    if(format==='xlsx'){await (await importTools()).exportExcel(matrix,name)}
    else{
     const quote=value=>{let str=String(value??'');if(/^\s*[=+@-]/.test(str))str="'"+str;return '"'+str.replace(/"/g,'""')+'"'};
     const csv='\uFEFF'+matrix.map(row=>row.map(quote).join(';')).join('\r\n');
     const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
     const link=document.createElement('a');link.href=url;link.download=name+'.csv';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }
    say('Exporterade '+people.data.length+' deltagare från '+label+'.');
   }catch(error){say('Exporten misslyckades. '+error.message,true)}
  }
  el('ldv-export-csv').onclick=()=>exportTrip('csv');
  el('ldv-export-xlsx').onclick=()=>exportTrip('xlsx');
  let importVersion=0, importPreview=null;
  const columnLabels={first_name:'Förnamn',last_name:'Efternamn',nickname:'Smeknamn',phone:'Telefon',who_is_who:'Presentation'};
  function resetImport(){
   ++importVersion;importPreview=null;el('trip-import-diff').replaceChildren();
   el('trip-import-state').textContent='';el('trip-import-apply').hidden=true;
  }
  el('trip').addEventListener('change',()=>{resetImport();el('trip-import-file').value=''});
  el('trip-import-file').addEventListener('change',resetImport);
  el('trip-import-preview').onclick=async()=>{
   resetImport();
   const version=importVersion,trip=Number(el('trip').value),file=el('trip-import-file').files[0];
   if(!trip||!file){el('trip-import-state').textContent='Välj en resa och en fil.';return}
   try{
    const rows=await (await importTools()).readImport(file);
    const {data,error}=await supabase.rpc('ldv_v3_trip_import',{p_trip:trip,p_rows:rows});
    if(version!==importVersion)return;
    if(error)throw error;
    let additions=0,modified=0;
    for(const row of data.rows){
     const changes=Object.entries(row.changes);
     if(row.status && !changes.length)continue;
     if(!row.status)additions++;if(changes.length)modified++;
     const item=document.createElement('li');item.textContent=row.person+(row.status?'':' · läggs till som preliminär');
     const fields=document.createElement('ul');
     for(const [key,[before,after]] of changes){const field=document.createElement('li');field.textContent=columnLabels[key]+': '+(before||'Tomt')+' → '+after;fields.append(field)}
     if(fields.childElementCount)item.append(fields);el('trip-import-diff').append(item);
    }
    el('trip-import-state').textContent=rows.length+' kontrollerade. '+additions+' nya på resan. '+modified+' personprofiler ändras.';
    if(additions||modified){importPreview={trip,rows,hash:data.hash,id:crypto.randomUUID()};el('trip-import-apply').hidden=false;el('trip-import-apply').disabled=false}
   }catch(error){if(version===importVersion)el('trip-import-state').textContent=error.message}
  };
  el('trip-import-apply').onclick=async()=>{
   const preview=importPreview,version=importVersion;
   if(!preview||preview.trip!==Number(el('trip').value))return;
   if(!confirm('Genomför de förhandsgranskade ändringarna på '+el('trip').selectedOptions[0].textContent+'?'))return;
   const btn=el('trip-import-apply');btn.disabled=true;
   try{
    const {data,error}=await supabase.rpc('ldv_v3_trip_import',{p_trip:preview.trip,p_rows:preview.rows,p_expected:preview.hash,p_request:preview.id});
    if(version!==importVersion)return;
    if(error)throw error;
    resetImport();el('trip-import-file').value='';el('trip-import-state').textContent='Importen är klar. '+data.imported+' rader behandlades.';
    await loadPeople();
   }catch(error){if(version===importVersion){el('trip-import-state').textContent=error.message;btn.disabled=false}}
  };
}
