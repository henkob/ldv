(function(){const cacheName='ldv-pod-audio-v1';const episodes=[...document.querySelectorAll('.pod-episode')];const status=document.getElementById('pod-status');const icon={play:"<svg viewBox=\"0 0 24 24\" width=\"23\" height=\"23\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"m8 5 12 7-12 7z\"/></svg>",pause:"<svg viewBox=\"0 0 24 24\" width=\"23\" height=\"23\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><rect x=\"6\" y=\"4\" width=\"4\" height=\"16\" rx=\"1\"/><rect x=\"14\" y=\"4\" width=\"4\" height=\"16\" rx=\"1\"/></svg>",download:"<svg viewBox=\"0 0 24 24\" width=\"23\" height=\"23\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M12 3v12m-5-5 5 5 5-5M5 17v4h14v-4\"/></svg>",remove:"<svg viewBox=\"0 0 24 24\" width=\"23\" height=\"23\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M5 5l14 14M19 5 5 19\"/></svg>"};const fileUrl=el=>new URL('pod/'+el.dataset.file,location.href).href;const format=t=>Number.isFinite(t)?Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0'):'--:--';async function cached(el){if(!('caches'in window))return false;return !!(await(await caches.open(cacheName)).match(fileUrl(el)))}async function refresh(el){const yes=await cached(el);const btn=el.querySelector('.pod-download');el.querySelector('.pod-state').textContent=yes?'Sparat offline':'Endast online';btn.innerHTML=yes?icon.remove:icon.download;btn.classList.toggle('is-saved',yes);btn.title=yes?'Ta bort nedladdning':'Ladda ner';btn.setAttribute('aria-label',(yes?'Ta bort nedladdning av ':'Ladda ner ')+el.querySelector('h2').textContent);return yes}async function save(el, downloadOnly=false) {
 const btn=el.querySelector('.pod-download');
 if(btn.disabled) return false;
 btn.disabled=true;
 try {
  const cache=await caches.open(cacheName);
  const url=fileUrl(el);
  if(await cache.match(url)){
   if(!downloadOnly) await cache.delete(url);
  }else{
   el.querySelector('.pod-state').textContent='Laddar ner…';
   const response=await fetch(url,{cache:'no-store'});
   if(response.status!==200 || /text\/html/i.test(response.headers.get('content-type')||'')) throw Error('Ljudfilen kunde inte hämtas.');
   await cache.put(url,response);
  }
  await refresh(el);
  return true;
 }catch(error){
  status.textContent='Nedladdningen misslyckades. Kontrollera anslutningen och ledigt utrymme.';
  await refresh(el).catch(()=>{el.querySelector('.pod-state').textContent='Offline ej tillgängligt'});
  return false;
 }finally{btn.disabled=false}
}
const podContainer=document.getElementById('pod-episodes');const podReduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;function animatePod(day,open){if(day._podAnim){day._podAnim.cancel();day._podAnim=null}const from=day.getBoundingClientRect().height;if(open)day.open=true;const to=open?day.scrollHeight:day.querySelector('summary').getBoundingClientRect().height+38;if(podReduced){day.open=open;return}const anim=day.animate([{height:from+'px'},{height:to+'px'}],{duration:650,easing:'cubic-bezier(.22,1,.36,1)'});day._podAnim=anim;anim.onfinish=()=>{if(day._podAnim!==anim)return;day.open=open;day._podAnim=null};anim.oncancel=()=>{if(day._podAnim===anim)day._podAnim=null}}podContainer.addEventListener('click', event=>{
 const summary=event.target.closest('summary.pod-heading');
 if(!summary) return;
 event.preventDefault();
 const day=summary.closest('.pod-episode'), opening=!day.open;
 if(opening) episodes.filter(other=>other!==day && other.open).forEach(other=>animatePod(other,false));
 animatePod(day,opening);
});
const player=document.createElement('audio');
player.preload='metadata';
let active=null;
const mini=document.getElementById('pod-mini');
const miniToggle=mini.querySelector('button');
const titleOf=el=>el.querySelector('h2').textContent;
const positionKey=el=>'ldv-pod-position:'+el.dataset.file;
function remember(){
 if(!active || !Number.isFinite(player.currentTime) || player.readyState===0) return;
 try{
  if(player.ended) sessionStorage.removeItem(positionKey(active));
  else sessionStorage.setItem(positionKey(active),String(player.currentTime));
 }catch{}
}
function sync(){
 for(const el of episodes){
  const playing=el===active && !player.paused;
  for(const control of el.querySelectorAll('.pod-back,.pod-forward,.pod-seek')) control.disabled=el!==active;
  const button=el.querySelector('.pod-play');
  button.innerHTML=playing?icon.pause:icon.play;
  button.setAttribute('aria-label',(playing?'Pausa ':'Spela ')+titleOf(el));
 }
 mini.hidden=!active || player.ended || !document.getElementById('podden').hidden || !!document.getElementById('ldv-gate');
 if(active){
  mini.querySelector('span').textContent=titleOf(active);
  miniToggle.textContent=player.paused?'Spela':'Pausa';
  miniToggle.setAttribute('aria-label',miniToggle.textContent+' '+titleOf(active));
 }
}
async function toggle(el){
 if(active===el && !player.paused){player.pause();return}
 if(active!==el){
  remember();player.pause();active=el;
  el.querySelector('.pod-content').prepend(player);
  player.src=fileUrl(el);
 }
 try{await player.play()}catch(error){if(error.name!=='AbortError') status.textContent='Kunde inte spela upp avsnittet.'}
 sync();
}
player.addEventListener('loadedmetadata',()=>{
 if(!active || !Number.isFinite(player.duration)) return;
 let saved=0;
 try{saved=Number(sessionStorage.getItem(positionKey(active)))}catch{}
 if(saved>0 && saved<player.duration) player.currentTime=saved;
 active.querySelector('.pod-duration').textContent=format(player.duration);
});
player.addEventListener('timeupdate',()=>{
 if(!active) return;
 active.querySelector('.pod-current').textContent=format(player.currentTime);
 if(player.duration>0) active.querySelector('.pod-seek').value=Math.round(player.currentTime/player.duration*1000);
});
for(const event of ['play','pause','ended'])player.addEventListener(event,()=>{if(event!=='play')remember();sync()});
window.addEventListener('pagehide',remember);
// Använd samma ljudspelare för appens knappar och enhetens mediekontroller.
if ('mediaSession' in navigator) {
 const session = navigator.mediaSession;
 const seek = time => {
  if (Number.isFinite(player.duration) && Number.isFinite(time)) {
   player.currentTime = Math.max(0, Math.min(time, player.duration));
  }
 };
 const actions = {
  play: () => { if (active && player.paused) toggle(active); },
  pause: () => player.pause(),
  seekbackward: event => seek(player.currentTime - (event.seekOffset ?? 15)),
  seekforward: event => seek(player.currentTime + (event.seekOffset ?? 30)),
  seekto: event => seek(event.seekTime)
 };
 for (const [action, handler] of Object.entries(actions)) {
  try { session.setActionHandler(action, handler); } catch { /* Stödet varierar mellan enheter. */ }
 }
 player.addEventListener('playing', () => {
  if ('MediaMetadata' in window && active) {
   session.metadata = new MediaMetadata({title: titleOf(active), album: 'LDV-podden'});
  }
  session.playbackState = 'playing';
 });
 player.addEventListener('pause', () => { session.playbackState = 'paused'; });
 for (const event of ['ended', 'emptied', 'error']) {
  player.addEventListener(event, () => {
   session.metadata = null;
   session.playbackState = 'none';
  });
 }
}

miniToggle.addEventListener('click',()=>{if(active)toggle(active)});
mini.querySelector('.pod-mini-open').addEventListener('click',()=>{show('podden');if(active){active.open=true;active.querySelector('.pod-play').focus()}});
new MutationObserver(sync).observe(document.getElementById('podden'),{attributes:true,attributeFilter:['hidden']});
episodes.forEach(el=>{
 el.querySelector('.pod-play').addEventListener('click',()=>toggle(el));
 el.querySelector('.pod-seek').addEventListener('input',event=>{if(active===el && player.duration>0)player.currentTime=Number(event.target.value)/1000*player.duration});
 el.querySelector('.pod-back').addEventListener('click',()=>{if(active===el)player.currentTime=Math.max(0,player.currentTime-15)});
 el.querySelector('.pod-forward').addEventListener('click',()=>{if(active===el && player.duration>0)player.currentTime=Math.min(player.duration,player.currentTime+30)});
 el.querySelector('.pod-download').addEventListener('click',()=>save(el));
 refresh(el).catch(()=>{el.querySelector('.pod-state').textContent='Offline ej tillgängligt'});
});
document.getElementById('pod-download-all').addEventListener('click',async function(){
 this.disabled=true;
 let saved=0;
 try{
  for(const [index,el] of episodes.entries()){
   status.textContent='Laddar ner '+(index+1)+' av '+episodes.length;
   if(await save(el,true))saved++;
  }
  status.textContent=saved===episodes.length?'Alla avsnitt är sparade offline.':saved+' av '+episodes.length+' avsnitt sparades. Försök igen för de återstående.';
 }finally{this.disabled=false}
});
sync();
if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});})();
