import {show} from './navigation.mjs';
import {initProfilePhoto} from './profile-photo.mjs';

export function initProfile({c}) {
  const profileForm=document.getElementById('ldv-myprofile-form'),profileFields=document.getElementById('ldv-myprofile-fields'),profileStatus=document.getElementById('ldv-myprofile-status'),profileImg=document.getElementById('ldv-myprofile-avatar');let myPersonId=null;
  const changedProfileFields=new Set();
  let savingProfile=false;
  let profileLoadVersion=0;
  function warnBeforeUnload(event){
   event.preventDefault();
   event.returnValue='';
  }
  function clearProfileChanges(){
   changedProfileFields.clear();
   window.removeEventListener('beforeunload',warnBeforeUnload);
  }
  profileFields.addEventListener('input',event=>{
   if(!event.target.name || event.target.readOnly) return;
   changedProfileFields.add(event.target.name);
   window.addEventListener('beforeunload',warnBeforeUnload);
   profileStatus.textContent='Osparade ändringar';
  });
  window.ldvMayLeaveProfile=()=>{
   if(savingProfile) return false;
   if(changedProfileFields.size && !window.confirm('Lämna Min profil och kasta osparade ändringar?')) return false;
   clearProfileChanges();
   ++profileLoadVersion;
   return true;
  };
  const profileSpecs=[['first_name','Förnamn'],['last_name','Efternamn'],['nickname','Smeknamn'],['email','E-postadress'],['phone','Telefonnummer'],['who_is_who','Vem är du?'],['instagram','Instagram – användarnamn'],['facebook','Facebook – länk till din profil']];
  function ldvDestinationFlag(destination){const d=String(destination||'').toLocaleLowerCase('sv');if(/🇦🇩|🇦🇹|🇫🇷|🇮🇹|🇨🇭|🇪🇸/.test(d))return '';if(/grandvalira|andorra|pas de la casa/.test(d))return ' 🇦🇩';if(/st[.]? anton|sankt anton|obertauern|ischgl|mayrhofen|saalbach|sölden/.test(d))return ' 🇦🇹';if(/gressoney|sauze d|canazei|cervinia|sestriere|ponte di legno|la thuile/.test(d))return ' 🇮🇹';if(/les arcs|serre chevalier|chamonix|les menuires|alpe d.huez/.test(d))return ' 🇫🇷';if(/engelberg|verbier|zermatt/.test(d))return ' 🇨🇭';return ''}
  async function loadMyHistory(){const list=document.getElementById('ldv-myprofile-history-list'),state=document.getElementById('ldv-myprofile-history-status');list.textContent='Läser resehistorik …';state.textContent='';const {data,error}=await c.rpc('ldv_my_trip_history');if(error){list.textContent='Resehistoriken behöver aktiveras av reseledningen i Supabase.';return}list.replaceChildren();if(!data?.length){list.textContent='Inga tidigare resor registrerade.';return}for(const trip of data){const label=document.createElement('label');label.classList.add('ldv-history-choice');const input=document.createElement('input');input.type='checkbox';input.checked=!!trip.participated;input.classList.add('ldv-history-checkbox');const name=document.createElement('span');name.textContent=trip.year+' – '+trip.destination+ldvDestinationFlag(trip.destination);label.append(input,name);list.append(label);input.addEventListener('change',async()=>{const wanted=input.checked;input.disabled=true;state.textContent='Sparar …';const {error}=await c.rpc('ldv_set_my_trip_history',{p_trip_id:trip.trip_id,p_participated:wanted});input.disabled=false;if(error){input.checked=!wanted;state.textContent='Kunde inte spara ändringen: '+error.message}else{trip.participated=wanted;state.textContent='Resehistoriken är uppdaterad.'}})}}
  async function loadMyProfile(){const version=++profileLoadVersion;myPersonId=null;profileFields.replaceChildren();profileStatus.textContent='Läser din profil …';const {data,error}=await c.rpc('ldv_v3_my_profile');if(version!==profileLoadVersion)return;if(error){profileStatus.textContent='Profilfunktionen behöver aktiveras i Supabase: '+error.message;return}const p=Array.isArray(data)?data[0]:data;if(!p){profileStatus.textContent='Ingen profil är kopplad till ditt inloggningskonto.';return}myPersonId=p.id;profileFields.replaceChildren();for(const [key,label] of profileSpecs){const wrap=document.createElement('label');wrap.classList.add('ldv-field');wrap.textContent=label;const el=key==='gender'?document.createElement('select'):key==='who_is_who'?document.createElement('textarea'):document.createElement('input');el.name=key;if(key==='gender'){for(const [value,text] of [['','Välj figur'],['Kvinna','Kvinna'],['Man','Man'],['Annat','Annat']])el.add(new Option(text,value));}el.value=key==='gender'?({'woman':'Kvinna','man':'Man'}[p[key]]||p[key]||''):p[key]||'';if(key==='gender'){c.rpc('ldv_my_skier_gender').then(({data,error})=>{if(!error)el.value=({'woman':'Kvinna','man':'Man'}[data]||data||'')})}el.classList.add('ldv-field-control');if(key==='email'){el.readOnly=true;el.setAttribute('aria-readonly','true');el.title='Kontakta reseledningen för att ändra inloggningsadress';}if(key==='who_is_who')el.rows=7;if(key==='instagram'){el.placeholder='t.ex. dittnamn (utan @)';el.autocomplete='off'}if(key==='facebook'){el.placeholder='t.ex. facebook.com/dittnamn';el.autocomplete='off'}if(key==='instagram'||key==='facebook')el.disabled=true;wrap.append(el);if(key==='facebook'||key==='email'){const tip=document.createElement('small');tip.className='ldv-profile-help';tip.textContent=key==='facebook'?'Öppna din Facebook-profil och välj Kopiera länk till profil, eller kopiera adressen från webbläsaren.':'E-postadressen används för inloggning. Kontakta reseledningen för att ändra den.';wrap.append(tip)}profileFields.append(wrap)}for(const key of ['helmet_color','jacket_color','pants_color']){const hidden=document.createElement('input');hidden.type='hidden';hidden.name=key;hidden.value=p[key]||'';profileFields.append(hidden)}c.rpc('ldv_my_social_profiles').then(({data,error})=>{if(error)return;const row=Array.isArray(data)?data[0]:data;if(!row)return;for(const key of ['instagram','facebook']){const el=profileFields.querySelector('[name="'+key+'"]');if(version===profileLoadVersion && el && !changedProfileFields.has(key)){el.value=row[key]||'';el.disabled=false}}});c.rpc('ldv_my_messenger').then(({data,error})=>{if(error)return;const row=Array.isArray(data)?data[0]:data;const el=profileFields.querySelector('[name="messenger"]');if(el)el.value=row?.messenger||''});profileStatus.textContent='';await Promise.all([refreshMyPhoto(),loadMyHistory()])}
  async function refreshMyPhoto(){if(!myPersonId)return;const {data,error}=await c.storage.from('ldv-avatars').createSignedUrl(myPersonId+'/avatar',3600);profileImg.hidden=!!error||!data?.signedUrl;if(!profileImg.hidden)profileImg.src=data.signedUrl+'&ldv_refresh='+Date.now()}
  profileForm.addEventListener('submit',async event=>{
   event.preventDefault();
   if(!myPersonId || savingProfile) return;
   const values=Object.fromEntries(new FormData(profileForm));
   const buttons=[document.getElementById('ldv-myprofile-save'),document.getElementById('ldv-myprofile-save-top')];
   savingProfile=true;
   profileFields.inert=true;
   buttons.forEach(button=>button.disabled=true);
   profileStatus.textContent='Sparar …';
   let saved=false;
   try {
    const {error}=await c.rpc('ldv_update_my_profile',{
     p_first_name:values.first_name,p_last_name:values.last_name,p_nickname:values.nickname,
     p_phone:values.phone,p_who_is_who:values.who_is_who,p_helmet_color:values.helmet_color,
     p_jacket_color:values.jacket_color,p_pants_color:values.pants_color
    });
    if(error) throw error;
    if(changedProfileFields.has('instagram') || changedProfileFields.has('facebook')){
     const {error:socialError}=await c.rpc('ldv_set_my_social_profiles',{p_instagram:values.instagram||null,p_facebook:values.facebook||null});
     if(socialError) throw Error('Profilen sparades, men de sociala länkarna kunde inte sparas. Försök igen.');
    }
    document.getElementById('ldv-header-profile-name').textContent=String(values.nickname||'').trim()||String(values.first_name||'').trim();
    clearProfileChanges();
    profileStatus.textContent='Din profil är sparad.';
    saved=true;
   }catch(error){
    profileStatus.textContent='Kunde inte slutföra sparandet. '+(error.message||'Försök igen.');
   }finally{
    savingProfile=false;
    profileFields.inert=false;
    buttons.forEach(button=>button.disabled=false);
   }
   if(saved){show('hem');window.ldvLoadParticipants?.()}
  });
  document.querySelector('[data-go="minprofil"]')?.addEventListener('click',loadMyProfile);

  const headerProfile=document.getElementById('ldv-header-profile');
  headerProfile.addEventListener('click',()=>{if(!document.getElementById('minprofil').hidden)return;show('minprofil');loadMyProfile()});
  let ldvHeaderPhotoLoading=null;
  async function loadHeaderProfilePhoto(){if(ldvHeaderPhotoLoading)return ldvHeaderPhotoLoading;ldvHeaderPhotoLoading=(async()=>{const img=document.getElementById('ldv-header-profile-img'),fallback=document.getElementById('ldv-header-profile-fallback'),nameEl=document.getElementById('ldv-header-profile-name');try{const {data:profile}=await c.rpc('ldv_v3_my_profile');const person=Array.isArray(profile)?profile[0]:profile;if(person)nameEl.textContent=String(person.nickname||'').trim()||String(person.first_name||'').trim();let id=person?.id;if(!id){const result=await c.rpc('ldv_my_person_id');id=result.data}if(!id)return;const storage=c.storage.from('ldv-avatars');for(const path of [id+'/avatar',id+'/avatar-full']){const {data,error}=await storage.createSignedUrl(path,3600);if(error||!data?.signedUrl)continue;const loaded=await new Promise(resolve=>{const test=new Image();test.onload=()=>resolve(true);test.onerror=()=>resolve(false);test.src=data.signedUrl});if(loaded){img.src=data.signedUrl;img.hidden=false;fallback.hidden=true;return}}img.hidden=true;fallback.hidden=false}catch(error){console.warn('Kunde inte läsa profilbilden',error)}})();try{return await ldvHeaderPhotoLoading}finally{ldvHeaderPhotoLoading=null}}
  initProfilePhoto({c, profileImg, getPersonId:()=>myPersonId, refreshMyPhoto, loadHeaderProfilePhoto, setProfileStatus:message=>{profileStatus.textContent=message}});
  function maySignOut() {
    return !savingProfile && (!changedProfileFields.size || confirm('Logga ut och kasta osparade ändringar?'));
  }
  return {loadHeaderProfilePhoto, clearProfileChanges, maySignOut};
}
