/* Visa ett användbart fel även om modulimporten eller behörighetsanropet fastnar. */
(function(){
 const savedLink = document.getElementById('saved-trip-link');
 function updateSavedLink() {
  try { savedLink.hidden = navigator.onLine || !localStorage.getItem('ldv-public-itinerary-v1'); }
  catch { savedLink.hidden = true; }
 }
 updateSavedLink();
 window.addEventListener('online',updateSavedLink);
 window.addEventListener('offline',updateSavedLink);
 const timer=setTimeout(()=>{
  const gate=document.getElementById('ldv-gate');
  const title=document.getElementById('gate-title');
  if(!gate||!title||title.textContent.trim()!=='Kontrollerar åtkomst …')return;
  const spinner=document.getElementById('ldv-gate-spinner');
  if(spinner)spinner.hidden=true;
  title.textContent='Åtkomstkontrollen tar för lång tid';
  const msg=document.getElementById('gate-msg');
  if(msg)msg.textContent='Det gick inte att slutföra kontrollen. Försök igen.';
  const retry=document.createElement('button');
  retry.type='button';retry.textContent='Försök igen';
  retry.classList.add('ldv-gate-retry');
  retry.onclick=()=>location.reload();
  document.getElementById('ldv-gate-panel')?.append(retry);
 },15000);
 window.addEventListener('pagehide',()=>clearTimeout(timer),{once:true});
})();
