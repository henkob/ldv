export function initAdminAuth({supabase, el, say, load}) {
  let recoveringPassword = false;
  async function refreshAdminCache(){if(window.__ldvAdminRefreshing)return;window.__ldvAdminRefreshing=true;try{if('serviceWorker' in navigator){const regs=await navigator.serviceWorker.getRegistrations();await Promise.all(regs.map(r=>r.unregister()))}if('caches' in window){const keys=await caches.keys();await Promise.all(keys.filter(k=>!k.startsWith('ldv-pod-audio-')).map(k=>caches.delete(k)))}}catch(e){console.warn('Admin cache refresh:',e)}finally{const u=new URL(location.href);u.searchParams.set('v',Date.now().toString());location.replace(u.href)}}
  const authLogo=document.getElementById('ldv-admin-auth-logo');authLogo.addEventListener('click',refreshAdminCache);authLogo.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();refreshAdminCache()}});
  async function authorize() {
   document.body.classList.add('ldv-admin-auth');
   el('panel').classList.add('hidden');
   if(recoveringPassword) return false;
   const {data:{user},error:authError}=await supabase.auth.getUser();
   if(recoveringPassword) return false;
   if(authError||!user){el('login').classList.remove('hidden');el('forgot').classList.remove('hidden');el('panel').classList.add('hidden');return false}
   const {data:admin,error:adminError}=await supabase.rpc('ldv_is_admin');
   if(recoveringPassword) return false;
   if(adminError||!admin){await supabase.auth.signOut();say('Kontot saknar administratörsbehörighet.',true);el('login').classList.remove('hidden');el('panel').classList.add('hidden');return false}
   document.body.classList.remove('ldv-admin-auth');el('login').classList.add('hidden');el('forgot').classList.add('hidden');el('panel').classList.remove('hidden');el('who').textContent='Inloggad som '+user.email;
   return true;
  }
  el('forgot').onclick=()=>{el('recovery-email').value=el('email').value.trim();el('login').classList.add('hidden');el('forgot').classList.add('hidden');el('recovery-request').classList.remove('hidden');el('ldv-admin-auth-heading').textContent='Återställ lösenord';say('');el('recovery-email').focus()};
  el('recovery-back').onclick=()=>{el('recovery-request').classList.add('hidden');el('login').classList.remove('hidden');el('forgot').classList.remove('hidden');el('ldv-admin-auth-heading').textContent='Reseledningen';say('');el('email').focus()};
  el('recovery-request').addEventListener('submit',async e=>{e.preventDefault();const email=el('recovery-email').value.trim();if(!email)return;const btn=el('recovery-request').querySelector('button[type=submit]');btn.disabled=true;try{const {error}=await supabase.auth.resetPasswordForEmail(email,{redirectTo:'https://test.ldv.nu/admin.html'});say(error?'Kunde inte skicka återställningsmejl: '+error.message:'Om adressen finns skickas ett mejl med en återställningslänk.',!!error)}finally{btn.disabled=false}});
  supabase.auth.onAuthStateChange(event => {
   if(event !== 'PASSWORD_RECOVERY') return;
   recoveringPassword = true;
   document.body.classList.add('ldv-admin-auth');
   for(const id of ['login','forgot','panel','recovery-request']) el(id).classList.add('hidden');
   el('ldv-admin-auth-heading').textContent = 'Välj nytt lösenord';
   el('reset').classList.remove('hidden');
   say('Ange ett nytt lösenord.');
  });
  el('reset').addEventListener('submit',async e=>{e.preventDefault();const password=el('newpassword').value;const {error}=await supabase.auth.updateUser({password});if(error){say('Kunde inte uppdatera lösenordet: '+error.message,true);return}recoveringPassword = false;el('reset').classList.add('hidden');el('forgot').classList.remove('hidden');el('newpassword').value='';say('Lösenordet är ändrat.');await load()});
  el('login').addEventListener('submit',async e=>{e.preventDefault();say('');const {error}=await supabase.auth.signInWithPassword({email:el('email').value,password:el('password').value});if(error){say('Inloggningen misslyckades. Kontrollera e-post och lösenord.',true);return}el('password').value='';await load()});
  el('logout').onclick=async()=>{if(window.ldvAdminConfirmLeave&&!window.ldvAdminConfirmLeave())return;await supabase.auth.signOut();say('Utloggad.');await load()};
  return {authorize, isRecovering:()=>recoveringPassword};
}
