// Åtkomst till appen: status med förklaring, huvudbrytare och öppningsperiod.
// Appen är öppen när brytaren är på, resan är aktuell och perioden tillåter det
// (manuell period, eller schemalagd period där nuet ligger mellan öppning och stängning).
const FIELDS = ['opens','departure','return','closes'];
const viennaNow = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Vienna',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date()).map(x => [x.type, x.value]));
  return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute;
};
const asDate = value => { const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value || ''); return m ? new Date(Date.UTC(+m[1], m[2]-1, +m[3], +m[4], +m[5])) : null; };
const dayFormat = new Intl.DateTimeFormat('sv-SE',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'});
const shortFormat = new Intl.DateTimeFormat('sv-SE',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});
const clock = d => String(d.getUTCHours()).padStart(2,'0')+'.'+String(d.getUTCMinutes()).padStart(2,'0');
const longTime = value => { const d = asDate(value); return d ? dayFormat.format(d)+' kl. '+clock(d) : ''; };
const shortTime = value => { const d = asDate(value); return d ? shortFormat.format(d).replace(/\./g,'')+' '+clock(d) : ''; };

export function initPeriod(supabase,el){
let periodRevision=null,periodRequest=0;
const periodForm=el('period-form');
const periodSubmit=periodForm.querySelector('[type=submit]');
const periodSection=el('access-period');
const reload=el('period-reload');

function setBadge(open){
  const badge=el('access-badge');
  badge.dataset.state=open?'published':'draft';
  badge.querySelector('use').setAttribute('href',open?'#admin-icon-preview':'#admin-icon-unpublish');
  badge.querySelector('span').textContent=open?'Öppen för deltagarna':'Stängd för deltagarna';
  el('dashboard-access').textContent=open?'Öppen':'Stängd';
}
// Förklarar varför appen är öppen eller stängd för den valda resan.
function explain(period,status,trip){
  const open=Boolean(status?.is_open)&&String(status?.active_trip_id)===String(trip);
  setBadge(open);
  const now=viennaNow(),scheduled=period.mode==='scheduled';
  let text;
  if(!period.active) text='Resan är inte aktuell. Bara den aktuella resan kan öppnas för deltagarna.';
  else if(open) text=scheduled?'Öppen till '+longTime(period.closes)+'.':'Öppen tills brytaren slås av.';
  else if(!period.manual_open) text='Brytaren är av.'+(scheduled&&now<period.opens?' Perioden börjar '+longTime(period.opens)+'.':'');
  else if(scheduled&&now<period.opens) text='Öppnar '+longTime(period.opens)+'.';
  else if(scheduled&&now>=period.closes) text='Perioden slutade '+longTime(period.closes)+'.';
  else if(period.mode==='closed') text='Ingen öppningsperiod är sparad.';
  else text='Stängd.';
  el('state').textContent=text;
}
function showError(name,message){
  const input=periodForm.elements[name],error=el('period-error-'+name);
  error.textContent=message;error.hidden=!message;
  input.toggleAttribute('aria-invalid',Boolean(message));
}
function validate(){
  const v=Object.fromEntries(FIELDS.map(f=>[f,periodForm.elements[f].value]));
  const errors={};
  for(const f of FIELDS)if(!v[f])errors[f]='Ange datum och tid.';
  if(!errors.opens&&!errors.departure&&v.opens>v.departure)errors.departure='Avresan kan inte vara före öppningen.';
  if(!errors.departure&&!errors.return&&v.departure>=v.return)errors.return='Hemkomsten måste vara efter avresan.';
  if(!errors.return&&!errors.closes){
    if(v.return>=v.closes)errors.closes='Appen måste stänga efter hemkomst.';
    else if(asDate(v.closes)-asDate(v.return)>7*864e5)errors.closes='Appen måste stänga senast 7 dygn efter hemkomst.';
  }
  return {v,errors};
}
function summarize(){
  const {v,errors}=validate();
  el('period-summary').textContent=Object.keys(errors).length?'':'Öppen för deltagarna '+shortTime(v.opens)+' – '+shortTime(v.closes)+'. Resan '+shortTime(v.departure)+' – '+shortTime(v.return)+'.';
}
periodForm.addEventListener('input',event=>{
  periodSection.toggleAttribute('data-unsaved',true);
  if(event.target.name)showError(event.target.name,'');
  summarize();
});
async function loadPeriod(){
 const request=++periodRequest;
 const trip=Number(el('trip').value);
 periodRevision=null;periodSubmit.disabled=true;reload.hidden=true;
 periodForm.reset();
 FIELDS.forEach(f=>showError(f,''));
 el('period-summary').textContent='';
 periodSection.toggleAttribute('data-unsaved',false);
 el('access-toggle').disabled=true;
 if(!trip){el('period-status').textContent='Välj en resa.';el('state').textContent='Välj en resa.';return}
 el('period-status').textContent='Läser period …';
 try{
  const [{data,error},{data:status}]=await Promise.all([supabase.rpc('ldv_v3_admin_get_period',{p_trip:trip}),supabase.rpc('ldv_access_status')]);
  if(request!==periodRequest)return;
  if(error)throw error;
  for(const field of FIELDS)periodForm.elements[field].value=data[field]||'';
  const dates = el('dashboard-dates');
  if (dates.dataset.tripId === String(trip)) {
    const format = new Intl.DateTimeFormat('sv-SE',{day:'numeric',month:'short',timeZone:'UTC'});
    const day = value => format.format(new Date(value.slice(0,10)+'T12:00:00Z')).replace(/\.$/,'');
    dates.textContent = data.departure && data.return ? day(data.departure)+' – '+day(data.return) : '';
  }
  periodRevision=data.revision;
  el('access-toggle').disabled=!data.active;
  el('access-toggle').checked=Boolean(data.manual_open);
  periodSubmit.disabled=false;
  explain(data,status?.[0],trip);
  summarize();
  el('period-status').textContent=data.mode==='scheduled'?'Schemalagd period är sparad.':data.mode==='legacy'?'Ingen schemalagd period. Brytaren styr ensam.':'Ingen öppningsperiod är sparad.';
 }catch(error){
  if(request===periodRequest){el('period-status').textContent='Kunde inte läsa perioden. Försök igen.';reload.hidden=false;}
 }
}
reload.addEventListener('click',loadPeriod);
periodForm.addEventListener('submit',async event=>{
 event.preventDefault();
 if(periodRevision===null || periodSubmit.disabled)return;
 const trip=Number(el('trip').value),request=periodRequest;
 const {v:fields,errors}=validate();
 FIELDS.forEach(f=>showError(f,errors[f]||''));
 const first=FIELDS.find(f=>errors[f]);
 if(first){el('period-status').textContent='Rätta de markerade fälten.';periodForm.elements[first].focus();return;}
 if(!confirm('Spara perioden för '+el('trip').selectedOptions[0].textContent+'? Deltagarnas åtkomst kan ändras direkt.'))return;
 periodSubmit.disabled=true;
 try{
  const {error}=await supabase.rpc('ldv_v3_admin_save_period',{p_trip:trip,p_revision:periodRevision,p_opens:fields.opens,p_departure:fields.departure,p_return:fields.return,p_closes:fields.closes});
  if(request!==periodRequest)return;
  if(error)throw error;
  await loadPeriod();
  el('period-status').textContent='Öppningsperioden är sparad.';
 }catch(error){
  if(request===periodRequest){el('period-status').textContent='Kunde inte spara perioden. '+error.message;periodSubmit.disabled=false;reload.hidden=false;}
 }
});
return {loadPeriod};
}
