export function initAdminTrips({supabase, el, load, loadPeople, ldvIsActiveParticipation}) {
  let tripSelectionVersion=0, creationAttempt;
  const peopleChecks=()=>[...el('create-people').querySelectorAll('label input[type=checkbox]')];
  function countPeople(){const all=peopleChecks();el('create-count').textContent=all.filter(c=>c.checked).length+' av '+all.length+' valda';}
  el('create-people').addEventListener('change',countPeople);
  el('create-all').addEventListener('click',()=>{peopleChecks().forEach(c=>c.checked=true);countPeople();});
  el('create-none').addEventListener('click',()=>{peopleChecks().forEach(c=>c.checked=false);countPeople();});
  function resetTripSelection(){
   ++tripSelectionVersion;
   const field=el('create-people');
   field.querySelectorAll('label').forEach(label=>label.remove());
   field.hidden=true;
   el('create-submit').disabled=false;
  }
  el('create-source').onchange=async()=>{
   resetTripSelection();
   const source=el('create-source').value, version=tripSelectionVersion;
   el('create-status').textContent='';
   if(!source)return;
   el('create-submit').disabled=true;
   const {data,error}=await supabase.rpc('ldv_admin_participants',{p_trip_id:Number(source)});
   if(version!==tripSelectionVersion)return;
   if(error){el('create-status').textContent='Kunde inte hämta deltagarlistan. Välj källresa igen.';return}
   const field=el('create-people');
   for(const person of (data??[]).filter(ldvIsActiveParticipation)){
    const label=document.createElement('label'), check=document.createElement('input');
    check.type='checkbox';check.value=person.person_id;
    label.append(check,document.createTextNode([person.first_name,person.last_name].filter(Boolean).join(' ')||'Person utan namn'));
    field.append(label);
   }
   field.hidden=!peopleChecks().length;countPeople();el('create-submit').disabled=false;
  };
  el('create-trip-form').onsubmit=async event=>{
   event.preventDefault();
   const form=event.currentTarget,button=el('create-submit'),out=el('create-status');
   if(button.disabled)return;
   const params={p_year:Number(el('create-year').value),p_destination:el('create-destination').value.trim(),p_source:Number(el('create-source').value)||null,p_people:[...el('create-people').querySelectorAll('input:checked')].map(input=>input.value)};
   const key=JSON.stringify(params);
   if(!creationAttempt||creationAttempt.key!==key)creationAttempt={key,id:crypto.randomUUID()};
   button.disabled=true;
   try{
    const {error}=await supabase.rpc('ldv_v3_admin_create_trip',{...params,p_request:creationAttempt.id});
    if(error)throw error;
    form.reset();resetTripSelection();creationAttempt=null;
    out.textContent='Resan '+params.p_year+' till '+params.p_destination+' har skapats med '+params.p_people.length+' preliminära deltagare.';
    await load();
   }catch(error){out.textContent=error.message||'Kunde inte skapa resan.'}
   finally{button.disabled=false}
  };
  let copyPreview=null;
  for(const id of ['copy-source','copy-target'])el(id).addEventListener('change',()=>{copyPreview=null;el('copy-confirm').hidden=true;el('copy-result').textContent='';});
  el('copy-preview').addEventListener('click',async()=>{
   const source=Number(el('copy-source').value),target=Number(el('copy-target').value),out=el('copy-result');
   copyPreview=null;el('copy-confirm').hidden=true;
   if(!source||!target||source===target){out.textContent='Välj två olika resor.';return}
   const btn=el('copy-preview');btn.disabled=true;out.textContent='Kontrollerar resorna …';
   try{
    const [a,b]=await Promise.all([supabase.rpc('ldv_admin_participants',{p_trip_id:source}),supabase.rpc('ldv_admin_participants',{p_trip_id:target})]);
    if(a.error||b.error)throw Error(a.error?.message||b.error?.message);
    const people=[...new Set((a.data||[]).filter(p=>ldvIsActiveParticipation(p)).map(p=>p.person_id).filter(Boolean))];
    const existing=b.data||[];
    if(existing.length){out.textContent='Målresan har redan '+existing.length+' deltagarposter. Kopiering är spärrad för att undvika att skriva över en påbörjad lista.';return}
    if(!people.length){out.textContent='Källresan har inga aktiva deltagare att kopiera.';return}
    copyPreview={source,target,people};
    out.textContent=people.length+' deltagare kan kopieras. Befintliga personprofiler återanvänds. Deltagarna läggs till som preliminära, utan rumsbokningar.';
    el('copy-confirm').hidden=false;
   }catch(err){out.textContent='Kunde inte förhandsgranska: '+err.message}finally{btn.disabled=false}
  });
  el('copy-confirm').addEventListener('click',async()=>{
   const p=copyPreview,out=el('copy-result');if(!p||p.source!==Number(el('copy-source').value)||p.target!==Number(el('copy-target').value))return;
   if(!confirm('Kopiera '+p.people.length+' deltagare till målresan som preliminära? Detta går inte att ångra automatiskt.'))return;
   const btn=el('copy-confirm');btn.disabled=true;el('copy-preview').disabled=true;
   try {
    const {data:copied,error}=await supabase.rpc('ldv_admin_copy_trip_selection',{
     p_source:p.source, p_target:p.target, p_expected:p.people
    });
    if(error) throw Error(error.message);
    out.textContent=copied+' deltagare har lagts till som preliminära på målresan.';
    if(Number(el('trip').value)===p.target) await loadPeople();
   }catch(err){out.textContent='Kontrollera målresan och förhandsgranska igen. '+err.message}
   finally{copyPreview=null;btn.hidden=true;btn.disabled=false;el('copy-preview').disabled=false}
  });
  return resetTripSelection;
}
