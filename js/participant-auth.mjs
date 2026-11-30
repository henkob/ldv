import {loadPublishedItinerary,saveTripReadingCopy,refreshPublishedItinerary} from './program.mjs?v=3.214';
import {startPageHistory} from './navigation.mjs';

export function initParticipantAuth({c, updateZooMenu, loadHeaderProfilePhoto, clearProfileChanges, maySignOut}) {
  const gate=document.getElementById('ldv-gate'),title=document.getElementById('gate-title'),msg=document.getElementById('gate-msg');
  const gateDiagnostics=(stage,detail='')=>{const t=document.getElementById('gate-msg');if(t&&document.getElementById('ldv-gate'))t.textContent=stage+(detail?' ('+detail+')':'');};
  window.addEventListener('error',e=>{if(!document.getElementById('ldv-gate'))return;document.getElementById('gate-title').textContent='Ett fel hindrar appen från att starta';gateDiagnostics('Tekniskt fel',e.message||'Okänt fel');});
  window.addEventListener('unhandledrejection',e=>{if(!document.getElementById('ldv-gate'))return;document.getElementById('gate-title').textContent='Ett fel hindrar appen från att starta';gateDiagnostics('Tekniskt fel',String(e.reason?.message||e.reason||'Okänt fel'));});
  const form=document.getElementById('ldv-email-form'),status=document.getElementById('ldv-login-msg'),signout=document.getElementById('ldv-signout');
  const appUrl=new URL('./',location.href).href;
  const spinner=document.getElementById('ldv-gate-spinner');
  function showGateResult(){spinner.hidden=true}

  const infoButton=document.getElementById('ldv-email-info'),infoHelp=document.getElementById('ldv-email-help');infoButton.addEventListener('click',()=>{const expanded=infoHelp.classList.toggle('ldv-help-open');infoButton.setAttribute('aria-expanded',String(expanded));});
  const codeForm = document.getElementById('ldv-code-form');
  let requestedEmail = '';
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const email=document.getElementById('ldv-email').value.trim().toLowerCase();
    const button=document.getElementById('ldv-send-code');
    button.disabled=true;
    status.textContent='Skickar kod …';
    codeForm.hidden = true;
    codeForm.reset();
    try {
      const {error}=await c.auth.signInWithOtp({email,options:{emailRedirectTo:appUrl,shouldCreateUser:false}});
      if(error) throw error;
      requestedEmail = email;
      codeForm.hidden = false;
      status.textContent='Om adressen är registrerad får du en engångskod via mejl. Skriv in koden här.';
    } catch {
      status.textContent='Kunde inte skicka koden. Försök igen eller kontakta reseledningen.';
    } finally {
      button.disabled=false;
    }
  });
  codeForm.addEventListener('submit', async event => {
    event.preventDefault();
    const button = codeForm.querySelector('button');
    button.disabled = true;
    try {
      const token = document.getElementById('ldv-email-code').value.trim();
      const {error} = await c.auth.verifyOtp({email: requestedEmail, token, type:'email'});
      if (error) throw error;
      codeForm.hidden = true;
      codeForm.reset();
      form.classList.remove('ldv-visible');
      await checkGate();
    } catch {
      status.textContent = 'Koden kunde inte verifieras. Kontrollera koden eller be om ett nytt mejl.';
    } finally {
      button.disabled = false;
    }
  });
  const menuSignout=document.getElementById('ldv-menu-signout');
  async function doSignout(){if(!document.getElementById('minprofil').hidden && !maySignOut())return;menuSignout.disabled=true;menuSignout.textContent='Loggar ut …';const {error}=await c.auth.signOut();if(error){menuSignout.disabled=false;menuSignout.innerHTML='<svg class="ldv-menu-icon" viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg>Logga ut';alert('Utloggningen misslyckades. Försök igen.');return}clearProfileChanges();location.replace(appUrl)}
  signout.addEventListener('click',doSignout);
  menuSignout.addEventListener('click',doSignout);



  async function checkGate(){title.removeAttribute('lang');try{gateDiagnostics('Kontrollerar om appen är öppen …');const {data,error}=await Promise.race([c.rpc('ldv_access_status'),new Promise((_,reject)=>setTimeout(()=>reject(new Error('Timeout vid kontroll av appstatus')),10000))]);if(error)throw error;if(data?.[0]?.is_open!==true){showGateResult();title.textContent='Appen är stängd';msg.textContent='Reseledningen öppnar LDV inför nästa resa.';window.ldvClosedPhase?.(title,msg);return}gateDiagnostics('Kontrollerar inloggning …');const {data:session}=await Promise.race([c.auth.getSession(),new Promise((_,reject)=>setTimeout(()=>reject(new Error('Timeout vid inloggningskontroll')),10000))]);const user=session?.session?.user;if(!user){showGateResult();title.textContent='Willkommen!';title.lang='de';document.getElementById('ldv-install-help').hidden=false;msg.textContent='';form.hidden=false;form.classList.add('ldv-visible');return}gateDiagnostics('Kontrollerar deltagarbehörighet …');const {data:allowed,error:accessError}=await Promise.race([c.rpc('ldv_is_participant'),new Promise((_,reject)=>setTimeout(()=>reject(new Error('Timeout vid deltagarkontroll')),10000))]);if(accessError){showGateResult();title.textContent='Behörighetskontrollen är inte klar';msg.textContent='Deltagarbehörigheten kunde inte verifieras. Kontakta reseledningen.';signout.hidden=false;signout.classList.add('ldv-visible');return}if(allowed===true){window.ldvActiveTripId=data[0].active_trip_id;window.ldvApplyPhase?.();try{await Promise.race([loadPublishedItinerary(c,data[0].active_trip_id),new Promise((_,reject)=>setTimeout(()=>reject(new Error("Timeout vid programläsning")),8000))]);}catch(e){console.warn("LDV publicerat program",e)}saveTripReadingCopy();gate.remove();document.documentElement.removeAttribute('data-access-pending');window.ldvRestartLogoAnimation?.();loadHeaderProfilePhoto();document.querySelectorAll('main section[id]').forEach(section=>section.hidden=section.id!=='hem');window.scrollTo({top:0,left:0,behavior:'instant'});document.documentElement.scrollTop=0;document.body.scrollTop=0;requestAnimationFrame(()=>{window.scrollTo(0,0);document.documentElement.scrollTop=0;document.body.scrollTop=0});startPageHistory();window.ldvLoadParticipants?.();const adminLink=document.getElementById('ldv-menu-admin');const gateAdminLink=document.getElementById('ldv-gate-settings');for(const link of [adminLink,gateAdminLink]){if(link){link.hidden=true}}const {data:isAdmin,error:adminError}=await c.rpc('ldv_is_admin');if(!adminError&&isAdmin===true){for(const link of [adminLink,gateAdminLink]){if(link){link.hidden=false}}}return}showGateResult();title.textContent='Ingen deltagarbehörighet';msg.textContent='Din e-postadress är inte kopplad till en deltagare i St. Anton 2027. Kontakta reseledningen.';signout.hidden=false;signout.classList.add('ldv-visible')}catch(e){showGateResult();title.textContent='Appen är tillfälligt otillgänglig';msg.textContent='Åtkomsten kunde inte kontrolleras. Kontrollera din anslutning och försök igen.';if(!gate.querySelector('[data-gate-retry]')){const retry=document.createElement('button');retry.type='button';retry.dataset.gateRetry='';retry.textContent='Försök igen';retry.onclick=()=>location.reload();msg.after(retry)}}}
  // Kontrollera om reseledningen stänger appen medan en deltagare redan är inne.
  let ldvRecheckInProgress=false;
  async function ldvRecheckOpenAccess(){
    if(ldvRecheckInProgress||document.hidden||document.getElementById('ldv-gate'))return;
    ldvRecheckInProgress=true;
    try{
      const {data,error}=await c.rpc('ldv_access_status');
      // Vid stängning eller misslyckad kontroll: dölj befintligt innehåll omedelbart.
      if(error||data?.[0]?.is_open!==true||data[0].active_trip_id!==window.ldvActiveTripId){
        document.body.classList.add('ldv-access-revoked');
        location.replace(appUrl);return;
      }
      await refreshPublishedItinerary(c);
    }catch(e){
      document.body.classList.add('ldv-access-revoked');
      location.replace(appUrl);
    }finally{ldvRecheckInProgress=false}
  }
  window.addEventListener('focus', async () => {
    ldvRecheckOpenAccess();
    const {data:{session}} = await c.auth.getSession();
    updateZooMenu(session);
  });
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)ldvRecheckOpenAccess()});
  setInterval(ldvRecheckOpenAccess,30000);
  return checkGate;
}
