import {initAdminDashboard} from './admin-dashboard.mjs?v=3.208';
import {initProfileViews} from './admin-profile-views.mjs?v=3.222';
import {initNotices} from './admin-notices.mjs?v=3.205';
import {initProgram} from './admin-program.mjs?v=3.205';
import {initItinerary} from './admin-itinerary.mjs?v=3.217';
import {initOverviewStatus} from './admin-overview.mjs?v=3.222';
import {initPeriod} from './admin-period.mjs?v=3.214';
import {initZoo} from './admin-zoo.mjs?v=3.222';
import {createLdvClient} from './supabase-client.mjs?v=3.220';
import {initAdminTripFiles} from './admin-trip-files.mjs';
import {initAdminTrips} from './admin-trips.mjs?v=3.222';
import {initAdminPhotos} from './admin-photos.mjs';
import {initAdminRooms} from './admin-rooms.mjs?v=3.211';
import {initAdminAuth} from './admin-auth.mjs?v=3.200';
// Ikoner i deltagarraden från den gemensamma ikonuppsättningen i admin.html (3.222).
function rowIcon(name,size,stroke,className){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),use=document.createElementNS(ns,'use');
 for(const [k,v] of Object.entries({'aria-hidden':'true',focusable:'false',viewBox:'0 0 24 24',width:size,height:size,fill:'none',stroke:'currentColor','stroke-width':stroke,'stroke-linecap':'round','stroke-linejoin':'round'}))svg.setAttribute(k,String(v));
 if(className)svg.setAttribute('class',className);
 use.setAttribute('href','#admin-icon-'+name);svg.append(use);return svg;
}

const supabase = createLdvClient();
const el=id=>document.getElementById(id);
initProfileViews(supabase,el);
const dashboard = initAdminDashboard(supabase,el,tripLabel);

const say=(s,err=false)=>{el('message').textContent=s;el('message').className=err?'error':'success'};
const ldvIsActiveParticipation=p=>!['cancelled','canceled','excluded','inactive','removed','withdrawn'].includes(String(p?.status||'').trim().toLowerCase());
let current=null;let peopleCache=[];let selectedCache=new Set();let tripCounts=new Map();let genderCache=new Map();let genderLoadToken=0;let historyRequest=0;let adminNotes=new Map();
async function load(){
 if(!await adminAuth.authorize()) return;
 const [{data:status,error:statusError},{data:trips,error:tripsError}]=await Promise.all([supabase.rpc('ldv_access_status'),supabase.rpc('ldv_admin_trips')]);
 if(adminAuth.isRecovering()) return;
 if(statusError||tripsError){say('Kunde inte läsa status eller resor. Kontrollera att adminfunktionerna är installerade.',true);return}
 current=status?.[0]??null;el('state').textContent=current?.is_open?'Öppen.':'Stängd.';el('access-toggle').checked=!!current?.is_open;
 el('trip').replaceChildren(new Option('Välj resa',''),...(trips??[]).map(t=>new Option(t.year+' – '+t.destination,String(t.id))));
 for(const id of ['copy-source','copy-target'])el(id).replaceChildren(new Option('Välj resa',''),...(trips??[]).map(t=>new Option(t.year+' – '+t.destination,String(t.id))));
 el('create-source').replaceChildren(new Option('Ingen – börja med en tom lista',''),...(trips??[]).map(t=>new Option(t.year+' – '+t.destination,String(t.id))));
 resetTripSelection();
 const ordered=[...(trips??[])].sort((a,b)=>Number(b.year)-Number(a.year));
 const active=ordered.find(t=>String(t.id)===String(current?.active_trip_id))??ordered[0];
 if(active){el('historical-trip-form').dataset.activeYear=String(active.year);el('create-source').value=String(active.id);el('create-year').value=Number(active.year)+1;el('create-source').dispatchEvent(new Event('change'));}
 // Alla resor i en lista. Att välja en resa stannar kvar i Resor.
 function selectTrip(id){if(!window.ldvAdminConfirmLeave?.())return;el('trip').value=String(id);el('trip').dispatchEvent(new Event('change'));const row=el('trip-list').querySelector('[data-trip-id="'+id+'"]');row?.querySelector('.trip-name').focus();el('trip-list-status').textContent='Du arbetar nu med '+row?.querySelector('.trip-name').textContent+'.';}
 const tripList=el('trip-list');tripList.replaceChildren();el('trip-list-status').textContent='';
 for(const t of ordered){
  const label=tripLabel(t.year+' – '+t.destination),row=document.createElement('li');row.className='trip-row';row.dataset.tripId=String(t.id);
  const nameEl=document.createElement('span');nameEl.className='trip-name';nameEl.tabIndex=-1;nameEl.textContent=label;
  const badges=document.createElement('span');badges.className='trip-badges';
  const live=document.createElement('span');live.className='trip-badge trip-badge-live';live.textContent='Aktiv i deltagarappen';live.hidden=String(t.id)!==String(current?.active_trip_id);
  const chosen=document.createElement('span');chosen.className='trip-badge trip-badge-selected';chosen.textContent='Vald i admin';
  badges.append(live,chosen);
  const button=document.createElement('button');button.type='button';button.className='admin-action secondary';button.textContent='Arbeta med resan';button.setAttribute('aria-label','Arbeta med '+label);button.onclick=()=>selectTrip(t.id);
  row.append(nameEl,badges,button);tripList.append(row);
 }
 const today=new Date(),year=today.getFullYear(),midsummerDay=20+(6-new Date(year,5,20).getDay()+7)%7,targetYear=year+(today.getMonth()>5||(today.getMonth()===5&&today.getDate()>midsummerDay)?1:0);const upcoming=(trips??[]).filter(t=>Number(t.year)>=targetYear).sort((a,b)=>Number(a.year)-Number(b.year))[0];if(current?.active_trip_id && (trips??[]).some(t=>String(t.id)===String(current.active_trip_id)))el('trip').value=String(current.active_trip_id);else if(upcoming)el('trip').value=String(upcoming.id);else if((trips??[]).length)el('trip').value=String([...trips].sort((a,b)=>Number(b.year)-Number(a.year))[0].id);updateTripHeading();dashboard.load(current,trips??[]);document.dispatchEvent(new Event('ldv-admin-ready'));await Promise.all([loadPeople(),loadPeriod()]);
}
function tripLabel(label) {
 const name = label.replace(/\bSt\.? Anton\b/i,'Sankt Anton');
 const d = name.toLowerCase();
 const flag = /st[.]? anton|sankt anton|obertauern|ischgl|mayrhofen|saalbach/.test(d)?'🇦🇹':/gressoney|sauze|canazei|cervinia|sestriere|ponte di legno|la thuile/.test(d)?'🇮🇹':/grandvalira|andorra/.test(d)?'🇦🇩':/les arcs|chamonix|serre chevalier|les menuires|alpe d.huez/.test(d)?'🇫🇷':/engelberg/.test(d)?'🇨🇭':'';
 return name+(flag&&!name.includes(flag)?' '+flag:'');
}
function updateTripHeading(){
 el('selected-trip-title').classList.toggle('is-active-trip', Boolean(current?.active_trip_id) && String(current.active_trip_id) === el('trip').value);
 el('selected-trip-title').textContent=tripLabel(el('trip').selectedOptions[0]?.textContent||'Välj resa');
 el('trip-files-trip').textContent=el('trip').value?el('selected-trip-title').textContent:'Ingen resa vald';
 for(const row of el('trip-list').children){const selected=row.dataset.tripId===el('trip').value;row.toggleAttribute('aria-current',selected);if(selected)row.setAttribute('aria-current','true');row.querySelector('.trip-badge-selected').hidden=!selected;row.querySelector('button').hidden=selected;}
}

initAdminTripFiles({supabase, el, say, loadPeople});
let historicalAttempt=null;
el('historical-trip-form').onsubmit=async event=>{
 event.preventDefault();
 const form=event.currentTarget,button=form.querySelector('button'),out=el('historical-status');
 const year=Number(el('historical-year').value),destination=el('historical-destination').value.trim();
 const activeYear=Number(form.dataset.activeYear);
 if(!destination||!Number.isInteger(year)||year<1900||!activeYear||year>=activeYear){out.textContent='Ange ett reseår före aktuell resa och en destination.';return;}
 const key=JSON.stringify([year,destination]);
 if(historicalAttempt?.key!==key)historicalAttempt={key,id:crypto.randomUUID()};
 button.disabled=true;
 try{
 const {error}=await supabase.rpc('ldv_v3_admin_create_trip',{p_year:year,p_destination:destination,p_source:null,p_people:[],p_request:historicalAttempt.id});
 if(error)throw error;
 historicalAttempt=null;form.reset();await load();out.textContent='Historisk resa registrerad.';
 }catch(error){out.textContent=error.message||'Kunde inte registrera resan.'}
 finally{button.disabled=false;}
};
const resetTripSelection = initAdminTrips({supabase, el, load, loadPeople, ldvIsActiveParticipation});
const {avatarFallback, loadAvatar, resetProfilePhoto} = initAdminPhotos({supabase, el, say, getPeople:()=>peopleCache, renderPeople});
const loadRooms = initAdminRooms({supabase, el, say, getPeople:()=>peopleCache, getSelection:()=>selectedCache,
  avatarFallback, loadAvatar});
async function changeTripParticipation(person,wanted){
   const tripId=Number(el('trip').value);
   const fullName=person.first_name+' '+person.last_name;
   const tripName=el('trip').selectedOptions[0]?.textContent||'den valda resan';
   if(!confirm(wanted?'Vill du lägga till '+fullName+' på '+tripName+'?':'Vill du ta bort '+fullName+' från '+tripName+'? Personen finns kvar i deltagarregistret.'))return false;
   const feedback=el('profile-trip-feedback');feedback.textContent='Sparar ändringen …';say('Sparar deltagarstatus för '+fullName+' …');
   let {error}=await supabase.rpc('ldv_admin_set_participation',{p_person_id:person.id,p_trip_id:tripId,p_selected:wanted});
   // Vid FK-hinder: behåll rumsnamnen och gör kvarvarande rumskamrat ensam.
   if(error&&!wanted&&(error.code==='23503'||/foreign key|room_assignments/i.test(error.message||''))){
    const {data:rooms,error:roomsError}=await supabase.rpc('ldv_admin_rooms',{p_trip_id:tripId});
    if(roomsError){error=roomsError;}
    else{
     const affected=(rooms||[]).filter(room=>room.person_id===person.id||room.roommate_person_id===person.id);
     let roomError=null;
     // Lossa först kvarvarande rumskamraters referenser till personen.
     for(const room of affected.filter(room=>room.person_id!==person.id)){
      const result=await supabase.rpc('ldv_admin_set_room',{p_trip_id:tripId,p_person_id:room.person_id,p_roommate_id:null,p_room_label:room.room_label||''});
      if(result.error){roomError=result.error;break;}
     }
     if(!roomError){
      const own=affected.find(room=>room.person_id===person.id);
      if(own){
       const result=await supabase.rpc('ldv_admin_set_room',{p_trip_id:tripId,p_person_id:person.id,p_roommate_id:null,p_room_label:own.room_label||''});
       roomError=result.error;
      }
     }
     if(roomError)error=roomError;
     else{
      const retry=await supabase.rpc('ldv_admin_set_participation',{p_person_id:person.id,p_trip_id:tripId,p_selected:false});
      error=retry.error;
     }
     await loadRooms();
    }
   }
   if(tripId!==Number(el('trip').value)){feedback.textContent='Resan har ändrats. Försök igen.';return false;}
   if(!error){
    const check=await supabase.rpc('ldv_admin_participants',{p_trip_id:tripId});
    if(check.error)error=check.error;
    else {
     const stillSelected=(check.data||[]).some(p=>p.person_id===person.id&&ldvIsActiveParticipation(p));
     if(stillSelected!==wanted)error={message:'Ändringen sparades inte i deltagarlistan. Kontrollera databasfunktionen ldv_admin_set_participation.'};
    }
   }
   if(error){
    feedback.textContent='Ändringen kunde inte sparas: '+error.message;
    say('Ändringen för '+fullName+' sparades inte: '+error.message,true);
    return false;
   }else{
    if(wanted)selectedCache.add(person.id);else selectedCache.delete(person.id);
    await loadPeople();
    if(selectedCache.has(person.id)!==wanted){feedback.textContent='Databasen visar fortfarande fel deltagarstatus. Ändringen är inte verifierad.';return false}
    feedback.textContent=wanted?'Personen är tillagd på resan.':'Personen är borttagen från resan.';
    say(feedback.textContent);
    return true;
   }
}
let deposits=null;
function renderPeople(){
 const list=el('people-list'),query=el('person-search').value.trim().toLocaleLowerCase('sv'),filter=document.querySelector('input[name="person-filter"]:checked')?.value||'all';
 list.replaceChildren();
 const filtered=peopleCache.filter(p=>{const selected=selectedCache.has(p.id);return (filter==='all'||(filter==='paid'?selected&&deposits!==null&&!deposits.has(p.id):filter==='rookies'?selected&&tripCounts.get(p.id)===0:filter==='selected'?selected:!selected))&&(p.first_name+' '+p.last_name).toLocaleLowerCase('sv').includes(query)});
 filtered.sort((a,b)=>(a.first_name||'').localeCompare(b.first_name||'','sv')||(a.last_name||'').localeCompare(b.last_name||'','sv'));
 const selectedCounts=[...selectedCache].map(id=>tripCounts.get(id)).filter(n=>Number.isFinite(n));
 const rookies=selectedCounts.filter(n=>n===0).length;
 const genders=[...selectedCache].map(id=>genderCache.get(id));
 const women=genders.filter(g=>g==='kvinna').length,men=genders.filter(g=>g==='man').length,unknown=genders.filter(g=>g!=='kvinna'&&g!=='man').length;
 const summary=el('people-count');
 const total=document.createElement('span');total.className='ldv-summary-total';
 total.append(document.createTextNode('Deltagare: '),Object.assign(document.createElement('strong'),{textContent:String(selectedCache.size)}),document.createTextNode(' (tot. '+peopleCache.length+')'));
 const badges=document.createElement('span');badges.className='ldv-summary-badges';
 for(const [emoji,value,title] of [['🐣',rookies,'Rookies'],['👩',women,'Kvinnor'],['👨',men,'Män'],...(unknown?[['❓',unknown,'Ej angivet eller ej inläst']]:[])]){
  const badge=document.createElement('span');badge.className='ldv-summary-badge';badge.title=title;badge.setAttribute('aria-label',title+': '+value);
  badge.append(document.createTextNode(emoji+' '),Object.assign(document.createElement('strong'),{textContent:String(value)}));badges.append(badge);
 }
 summary.replaceChildren(total,badges);
 for(const [key,title,count] of [['all','Alla',peopleCache.length],['selected','Med på resan',selectedCache.size],['unselected','Ej med',peopleCache.length-selectedCache.size],['rookies','Rookies',rookies],['paid','Ej klar',deposits?[...selectedCache].filter(id=>!deposits.has(id)).length:'–']])document.querySelector('[data-filter-count="'+key+'"]').textContent=title+' ('+count+')';
 if(!filtered.length){list.textContent='Inga personer matchar filtret.';return}
 for(const person of filtered){
  const label=document.createElement('div');label.className='person-row';
  const cb=document.createElement('input');cb.type='checkbox';cb.checked=selectedCache.has(person.id);cb.setAttribute('aria-label','Deltar i vald resa: '+person.first_name+' '+person.last_name);
  cb.onchange=async()=>{
   const wanted=cb.checked;
   cb.disabled=true;
   try{
    const success=await changeTripParticipation(person,wanted);
    if(!success){cb.checked=!wanted;cb.disabled=false}
   }catch(error){
    cb.checked=!wanted;cb.disabled=false;
    say('Kunde inte ändra deltagandet: '+error.message,true);
   }
  };
  const avatar=document.createElement('img');avatar.className='avatar avatar-small';avatar.alt='';avatar.src=avatarFallback(person);loadAvatar(person.id,avatar);const name=document.createElement('span');name.className='ldv-person-name';name.textContent=person.first_name+' '+person.last_name+(tripCounts.get(person.id)===0?' 🐣':'');const noteText=String(adminNotes.get(person.id)||'').trim();const hasNote=noteText!==''&&!/^[\-–—]+$/.test(noteText);const note=hasNote?document.createElement('span'):null;if(note){note.className='ldv-person-note';note.title=noteText;note.replaceChildren(rowIcon('note',15,1.8,'ldv-note-icon'));note.append(document.createTextNode(noteText));}
  const view=document.createElement('button');view.type='button';view.className='admin-action secondary edit-person';view.replaceChildren(rowIcon('person-edit',24,2));view.dataset.ldvActionReady='1';view.title='Redigera '+person.first_name+' '+person.last_name;view.setAttribute('aria-label',view.title);view.onclick=()=>openProfile(person.id);const paid=document.createElement('button');paid.type='button';paid.className='admin-action person-deposit';paid.disabled=!cb.checked;paid.dataset.ldvActionReady='1';paid.replaceChildren(rowIcon(deposits?.has(person.id)?'done':'todo',24,2));paid.setAttribute('aria-pressed',String(!!deposits?.has(person.id)));paid.setAttribute('aria-label','Klar: '+person.first_name+' '+person.last_name);paid.title=deposits?.has(person.id)?'Klar':'Markera som klar';
 paid.onclick=async()=>{const tripId=Number(el('trip').value),wanted=!deposits?.has(person.id);paid.disabled=true;try{const {error}=await supabase.rpc('ldv_admin_set_deposit',{p_trip_id:tripId,p_person_id:person.id,p_paid:wanted});if(error)throw error;if(tripId===Number(el('trip').value)){if(deposits){if(wanted)deposits.add(person.id);else deposits.delete(person.id);renderPeople();}else await loadPeople();say(wanted?'Deltagaren är klar.':'Klar-markeringen är borttagen.');}}catch(error){say('Kunde inte ändra Klar: '+error.message,true);paid.disabled=false;}};
 const noteButton=document.createElement('button');noteButton.type='button';noteButton.className='admin-action person-note-button';noteButton.dataset.hasNote=String(hasNote);noteButton.dataset.ldvActionReady='1';noteButton.replaceChildren(rowIcon('note-edit',24,1.8));noteButton.title=hasNote?noteText:'Lägg till anteckning';noteButton.setAttribute('aria-label','Anteckning: '+person.first_name+' '+person.last_name);noteButton.onclick=async()=>{await openProfile(person.id);el('profile-admin-note').focus();};
 const toggle=document.createElement('label');toggle.className='person-toggle';const track=document.createElement('span');track.className='access-track';track.setAttribute('aria-hidden','true');toggle.append(cb,track);
 label.append(toggle,avatar,name,paid,noteButton,view);list.append(label);

 }
}
async function loadPeople(){
 const tripId=Number(el('trip').value),list=el('people-list');
 el('dashboard-guests').textContent='–';el('dashboard-rooms').textContent='–';
 genderLoadToken++;list.replaceChildren();deposits=null;adminNotes=new Map();el('people-count').textContent='';peopleCache=[];selectedCache=new Set();tripCounts=new Map();
 if(!tripId){list.textContent='Välj en resa först.';return}
 list.textContent='Läser personregistret …';
 const [{data:people,error:e1},{data:participants,error:e2},{data:counts,error:e3}]=await Promise.all([supabase.rpc('ldv_admin_people'),supabase.rpc('ldv_admin_participants',{p_trip_id:tripId}),supabase.rpc('ldv_admin_trip_counts',{p_trip_id:tripId})]);
 if(tripId!==Number(el('trip').value))return;
 const depositResult=await supabase.rpc('ldv_admin_list_deposits',{p_trip_id:tripId});
 if(tripId!==Number(el('trip').value))return;
 if(depositResult.error)say('Kunde inte läsa Klar-status: '+depositResult.error.message,true);
 deposits=depositResult.error?null:new Set((depositResult.data||[]).filter(r=>r.paid).map(r=>r.person_id));
 const {data:noteRows,error:notesError}=await supabase.from('ldv_admin_notes').select('person_id,note');if(!notesError)adminNotes=new Map((noteRows||[]).map(n=>[n.person_id,n.note||'']));else console.warn('Adminnoteringar kunde inte läsas. Kontrollera SQL-migrationen.',notesError);
 if(tripId!==Number(el('trip').value))return;
 if(e1||e2){list.textContent='Kunde inte läsa deltagare. Kontrollera adminfunktionerna i Supabase.';return}
 if(!people?.length){list.textContent='Inga personer i registret ännu.';return}
 peopleCache=[...people].sort((a,b)=>(a.first_name+' '+a.last_name).localeCompare(b.first_name+' '+b.last_name,'sv'));
 selectedCache=new Set((participants??[]).filter(p=>ldvIsActiveParticipation(p)).map(p=>p.person_id));
 el('dashboard-guests').textContent=String(selectedCache.size);
 const genderToken=++genderLoadToken;
 const ids=[...selectedCache].filter(id=>!genderCache.has(id));
 (async()=>{let next=0;async function worker(){while(next<ids.length){const id=ids[next++];const {data,error}=await supabase.rpc('ldv_admin_person_gender',{p_person_id:id});if(genderToken!==genderLoadToken)return;genderCache.set(id,error?'':String(data||'').trim().toLocaleLowerCase('sv'));}}await Promise.all(Array.from({length:Math.min(6,ids.length)},()=>worker()));if(genderToken===genderLoadToken)renderPeople();})();
 if(!e3)tripCounts=new Map((counts??[]).map(c=>[c.person_id,Number(c.previous_trips)]));else say('Antal tidigare resor visas när migration 006 körts i Supabase.',true);
 renderPeople();await loadRooms();
}
let viewRequest=0,viewPersonId=null;
function closeView(){viewRequest++;el('view-overlay').classList.add('hidden');if(el('profile-overlay').classList.contains('hidden'))document.body.classList.remove('profile-modal-open')}
el('view-close').onclick=closeView;el('view-done').onclick=closeView;
el('view-overlay').addEventListener('click',e=>{if(e.target===el('view-overlay'))closeView()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!el('view-overlay').classList.contains('hidden'))closeView()});
el('view-edit').onclick=()=>{const id=viewPersonId;closeView();if(id)openProfile(id)};


async function viewPerson(id){
 const request=++viewRequest;viewPersonId=id;
 el('view-overlay').classList.remove('hidden');document.body.classList.add('profile-modal-open');
 el('view-title').textContent='Läser person …';el('view-content').textContent='Hämtar uppgifter …';
 const {data,error}=await supabase.rpc('ldv_v3_admin_person_profile',{p_person_id:id});
 if(request!==viewRequest)return;
 if(error||!data?.[0]){el('view-title').textContent='Kunde inte visa person';el('view-content').textContent=error?.message??'Personen hittades inte.';return}
 const p=data[0];
 const rookie=tripCounts.get(id)===0;
 const nickname=String(p.nickname||'').trim();
 el('view-title').textContent=p.first_name+(nickname?' ”'+nickname+'”':'')+' '+p.last_name;
 const photo=document.createElement('img');photo.className='ldv-view-photo';photo.alt='Profilbild för '+p.first_name;photo.src=avatarFallback(p);
 el('view-avatar').replaceChildren(photo);(async()=>{const storage=supabase.storage.from('ldv-avatars');let result=await storage.createSignedUrl(id+'/avatar-full',3600);if(result.error||!result.data?.signedUrl)result=await storage.createSignedUrl(id+'/avatar',3600);if(!result.error&&result.data?.signedUrl&&photo.isConnected)photo.src=result.data.signedUrl})();
 const dl=document.createElement('dl');
 const add=(label,value)=>{const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=String(value??'').trim()||'–';dl.append(dt,dd)};
 const {data:gender}=await supabase.rpc('ldv_admin_person_gender',{p_person_id:p.id});
 if(request!==viewRequest)return;
 const g=String(gender||'').toLocaleLowerCase('sv');
 el('view-title').textContent+=(g==='kvinna'?' 👩':g==='man'?' 👨':'')+(rookie?' 🐣':'');
 add('E-post',p.email);add('Telefon',p.phone);
 el('view-content').replaceChildren(dl);el('view-close').focus();
}
async function openProfile(id){
 const request=++historyRequest;
 el('participants-section').open=true;const panel=el('profile-overlay');el('profile-panel').classList.remove('hidden');panel.classList.remove('hidden');document.body.classList.add('profile-modal-open');el('profile-title').textContent='Läser personprofil …';
 const {data,error}=await supabase.rpc('ldv_v3_admin_person_profile',{p_person_id:id});
 if(error){say('Kunde inte läsa profilen. Kör migration 004 i Supabase först: '+error.message,true);closeProfile();return}
 if(request!==historyRequest)return;const p=data?.[0];if(!p){say('Personen kunde inte hittas.',true);closeProfile();return}
 el('profile-id').value=p.id;el('profile-admin-note').value=adminNotes.get(p.id)||'';el('profile-delete').textContent='Radera '+p.first_name+' '+p.last_name+' från registret';resetProfilePhoto();el('profile-avatar').src=avatarFallback(p);loadAvatar(id,el('profile-avatar'));el('profile-title').textContent=p.first_name+' '+p.last_name;await loadHistory(p.id);
 for(const [field,key] of Object.entries({first:'first_name',last:'last_name',nickname:'nickname',email:'email',phone:'phone',bio:'who_is_who',helmet:'helmet_color',jacket:'jacket_color',pants:'pants_color'}))el('profile-'+field).value=p[key]??'';
 const {data:genderData,error:genderError}=await supabase.rpc('ldv_admin_person_gender',{p_person_id:p.id});el('profile-gender').value=genderError?'':(genderData||'');el('profile-gender').disabled=!!genderError;if(genderError)say('Könsfältet kräver att SQL-migrationen aktiveras.',true);el('profile-close').focus();
}
function destinationFlag(destination){const d=String(destination||'').toLocaleLowerCase('sv');if(/🇦🇩|🇦🇹|🇫🇷|🇮🇹|🇨🇭|🇪🇸/.test(d))return '';if(/grandvalira|andorra|pas de la casa/.test(d))return ' 🇦🇩';if(/st[.]? anton|sankt anton|obertauern|ischgl|mayrhofen|saalbach|sölden/.test(d))return ' 🇦🇹';if(/gressoney|sauze d|canazei|cervinia|sestriere|ponte di legno|la thuile/.test(d))return ' 🇮🇹';if(/les arcs|serre chevalier|chamonix|les menuires|alpe d.huez/.test(d))return ' 🇫🇷';if(/engelberg|verbier|zermatt/.test(d))return ' 🇨🇭';return ''}
async function loadHistory(id){
 const request=++historyRequest,list=el('history-list');list.textContent='Läser resehistorik …';el('history-summary').textContent='';el('history-feedback').textContent='';
 const {data,error}=await supabase.rpc('ldv_admin_person_history',{p_person_id:id});
 if(request!==historyRequest||el('profile-id').value!==id)return;
 if(error){list.textContent='Kunde inte läsa historiken. Kör migration 005 i Supabase. '+error.message;return}
 const history=data??[];list.replaceChildren();
 const summary=()=>{const count=history.filter(t=>t.participated).length;el('history-summary').textContent=count+' tidigare resor'+(count===0?' · Rookie':'');};
 summary();
 if(!history.length){list.textContent='Inga tidigare resor registrerade.';return}
 for(const trip of history){
  const label=document.createElement('label');label.className='history-row';
  const cb=document.createElement('input');cb.type='checkbox';cb.checked=trip.participated;
  const name=document.createElement('span');name.textContent=trip.year+' – '+trip.destination+destinationFlag(trip.destination);
  label.append(cb,name);list.append(label);
  cb.onchange=async()=>{
   const wanted=cb.checked;cb.disabled=true;
   const feedback=el('history-feedback');feedback.textContent='Sparar '+trip.year+' …';feedback.className='history-feedback';
   try{
    const {error}=await supabase.rpc('ldv_admin_set_person_history',{p_person_id:id,p_trip_id:trip.trip_id,p_participated:wanted});
    if(error)throw error;
    // Läs tillbaka från databasen så att kryssrutan aldrig visar ett osparat värde.
    const {data:verified,error:verifyError}=await supabase.rpc('ldv_admin_person_history',{p_person_id:id});
    if(verifyError)throw verifyError;
    const saved=(verified||[]).find(t=>String(t.trip_id)===String(trip.trip_id));
    if(!saved||Boolean(saved.participated)!==wanted)throw new Error('Databasen bekräftade inte ändringen. Kontrollera att resehistoriken får uppdateras.');
    trip.participated=wanted;cb.checked=wanted;summary();
    tripCounts.set(id,history.filter(t=>t.participated&&t.year<Number(el('trip').selectedOptions[0]?.textContent?.slice(0,4))).length);
    renderPeople();feedback.textContent=trip.year+' är '+(wanted?'markerad som deltagit.':'avmarkerad.') ;
   }catch(error){
    cb.checked=!wanted;
    feedback.textContent='Kunde inte spara '+trip.year+': '+(error.message||'Okänt fel')+'. Ändringen har återställts.';
    feedback.className='history-feedback error';
    window.alert('Kunde inte spara resehistoriken för '+trip.year+'.\n\n'+(error.message||'Okänt fel')+'\n\nÄndringen har återställts.');
    console.error('LDV resehistorik', {personId:id,tripId:trip.trip_id,wanted,error});
   }finally{cb.disabled=false}
  };
 }
}
el('profile-delete').onclick=async()=>{
 const id=el('profile-id').value,p=peopleCache.find(x=>x.id===id);if(!p)return;
 const name=p.first_name+' '+p.last_name;
 if(!confirm('Radera '+name+' permanent? Alla deltaganden, tidigare resor och rumsplaceringar för personen tas bort. Detta går inte att ångra.'))return;
 const typed=prompt('Skriv RADERA för att bekräfta att '+name+' ska tas bort permanent.');
 if(typed!=='RADERA')return;
 const btn=el('profile-delete');btn.disabled=true;
 const {error}=await supabase.rpc('ldv_admin_delete_person',{p_person_id:id});btn.disabled=false;
 if(error){say('Kunde inte radera personen: '+error.message,true);return}
 historyRequest++;closeProfile();say(name+' har raderats.');await loadPeople();
};
function closeProfile(){historyRequest++;el('profile-overlay').classList.add('hidden');document.body.classList.remove('profile-modal-open');}
el('profile-close').onclick=closeProfile;
el('profile-overlay').addEventListener('click',e=>{if(e.target===el('profile-overlay'))closeProfile()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!el('profile-overlay').classList.contains('hidden'))closeProfile()});
el('profile-cancel').onclick=closeProfile;
el('profile-form').addEventListener('submit',async e=>{
 e.preventDefault();const form=el('profile-form'),btn=form.querySelector('[type=submit]');btn.disabled=true;
 const params={p_person_id:el('profile-id').value};
 for(const [field,key] of Object.entries({first:'first_name',last:'last_name',nickname:'nickname',email:'email',phone:'phone',bio:'who_is_who',helmet:'helmet_color',jacket:'jacket_color',pants:'pants_color'}))params['p_'+key]=el('profile-'+field).value.trim();
 const {error}=await supabase.rpc('ldv_v3_admin_save_person',params);btn.disabled=false;
 if(error){say('Kunde inte spara profilen: '+error.message,true);return}
 if(!el('profile-gender').disabled){const {error:genderError}=await supabase.rpc('ldv_admin_set_person_gender',{p_person_id:params.p_person_id,p_gender:el('profile-gender').value||null});if(genderError){say('Profilen sparades, men kön kunde inte sparas: '+genderError.message,true);return}}
 const noteValue=el('profile-admin-note').value.trim();const {error:noteError}=await supabase.from('ldv_admin_notes').upsert({person_id:params.p_person_id,note:noteValue},{onConflict:'person_id'});if(noteError){say('Profilen sparades, men adminnoteringen kunde inte sparas: '+noteError.message,true);return}
 closeProfile();say('Personprofilen är sparad.');await loadPeople();
});
el('person-search').addEventListener('input',renderPeople);
document.querySelectorAll('input[name="person-filter"]').forEach(radio=>radio.addEventListener('change',renderPeople));

el('trip').addEventListener('change',()=>{updateTripHeading();loadPeople();loadPeriod()});
initItinerary(supabase,el);
initProgram(supabase,el);
initNotices(supabase,el);

for(const section of document.querySelectorAll('#participants-section,#rooms-section'))section.addEventListener('toggle',()=>{if(section.open){for(const other of document.querySelectorAll('#participants-section,#rooms-section'))if(other!==section)other.open=false}});
el('add-person').addEventListener('submit',async e=>{
 e.preventDefault();
 const first=el('first').value.trim(),last=el('last').value.trim();
 if(!first||!last)return;
 const {data,error}=await supabase.rpc('ldv_admin_add_person',{p_first_name:first,p_last_name:last,p_email:el('person-email').value.trim()||null,p_phone:el('person-phone').value.trim()||null});
 if(error){say('Kunde inte lägga till personen: '+error.message,true);return}
 el('add-person').reset();say('Personen är skapad. Du kan nu välja personen på fliken Deltagare.');await loadPeople();
});

const {loadPeriod}=initPeriod(supabase,el);
initZoo(supabase,el);
initOverviewStatus(supabase,el);
async function change(open){
 const id=Number(el('trip').value);if(open&&!id){say('Välj aktuell resa först.',true);return}
 if(!confirm(open?'Slå på deltagarappen för vald resa? Den blir öppen inom öppningsperioden.':'Slå av deltagarappen? Den stängs för alla deltagare.'))return;
 el('access-toggle').disabled=true;
 const {error}=await supabase.rpc('ldv_set_access',{p_is_open:open,p_trip_id:open?id:null});
 el('access-toggle').disabled=false;
 if(error){say('Ändringen misslyckades: '+error.message,true);return}
 say(open?'Deltagarappen är påslagen. Den sparade öppningsperioden gäller.':'Deltagarappen är avslagen och stängd för deltagarna.');await load()
}
el('access-toggle').addEventListener('change',async e=>{const wanted=e.target.checked;e.target.checked=!wanted;await change(wanted)});



const dupNorm=s=>String(s||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('sv');
el('duplicates-scan').addEventListener('click',async()=>{
 const target=el('duplicates-result');target.textContent='Söker i personregistret …';el('duplicates-scan').disabled=true;
 try{
  const {data,error}=await supabase.rpc('ldv_admin_people');if(error)throw error;
  const byName=new Map();for(const p of data||[]){const name=dupNorm(p.first_name+' '+p.last_name);byName.set(name,[...(byName.get(name)||[]),p])}
  const groups=[...byName.values()].filter(g=>g.length>1).sort((a,b)=>(a[0].last_name||'').localeCompare(b[0].last_name||'','sv'));
  target.replaceChildren();const heading=document.createElement('p');heading.textContent=(data||[]).length+' registerposter. '+groups.length+' namn med flera poster. Klicka på en grupp för att jämföra personuppgifter och resehistorik.';target.append(heading);
  if(!groups.length)return;
  for(const group of groups){const details=document.createElement('details');details.classList.add('ldv-duplicate-group');const summary=document.createElement('summary');summary.textContent=group[0].first_name+' '+group[0].last_name+' ('+group.length+' poster)';details.append(summary);
   const content=document.createElement('div');content.classList.add('ldv-duplicate-grid');details.append(content);target.append(details);
   let loaded=false;details.addEventListener('toggle',async()=>{if(!details.open||loaded)return;loaded=true;for(const p of group){const card=document.createElement('div');card.classList.add('ldv-duplicate-card');card.textContent='Läser profil …';content.append(card);const [{data:profile,error:e1},{data:history,error:e2}]=await Promise.all([supabase.rpc('ldv_v3_admin_person_profile',{p_person_id:p.id}),supabase.rpc('ldv_admin_person_history',{p_person_id:p.id})]);const person=profile?.[0]||p;card.replaceChildren();const title=document.createElement('strong');title.textContent=person.first_name+' '+person.last_name;card.append(title);const dl=document.createElement('dl');for(const [label,value] of [['ID',p.id],['E-post',person.email],['Telefon',person.phone],['Smeknamn',person.nickname],['Presentation',person.who_is_who],['Hjälm',person.helmet_color],['Jacka',person.jacket_color],['Byxor',person.pants_color],['Resehistorik',e2?'Kunde inte läsa':(history||[]).filter(t=>t.participated).map(t=>t.year+' '+t.destination+destinationFlag(t.destination)).join(', ')||'Ingen registrerad']]){const dt=document.createElement('dt');dt.classList.add('ldv-emphasis');dt.textContent=label;const dd=document.createElement('dd');dd.classList.add('ldv-definition');dd.textContent=String(value??'')||'–';dl.append(dt,dd)}card.append(dl);if(e1){const err=document.createElement('p');err.textContent='Profilfel: '+e1.message;card.append(err)}const btn=document.createElement('button');btn.type='button';btn.textContent='Öppna personprofil';btn.addEventListener('click',()=>openProfile(p.id));card.append(btn)} });
  }
 }catch(err){target.textContent='Kunde inte granska registret: '+err.message}finally{el('duplicates-scan').disabled=false}
});
const adminAuth = initAdminAuth({supabase, el, say, load});
load();
