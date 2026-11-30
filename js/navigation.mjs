const appPages = new Set(Array.from(document.querySelectorAll('main.wrap > section[id]'), section=>section.id));
let currentEntry = null;
const entryScroll = new Map();
function displayPage(id, top = 0) {
 const more=document.getElementById('ldv-primary-more');const extra=!['hem','program','deltagare','resinfo'].includes(id);more.classList.toggle('active',extra);if(extra)more.setAttribute('aria-current','page');else more.removeAttribute('aria-current');
 
 document.querySelectorAll('main.wrap > section[id]').forEach(section=>section.hidden=section.id!==id);
 document.querySelectorAll('.nav button,.ldv-primary-nav button[data-page]').forEach(button=>{const active=button.dataset.page===id;button.classList.toggle('active',active);if(active)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current')});
 window.scrollTo({top,behavior:'instant'});
 window.ldvRestartLogoAnimation?.(id);
 if(id==='zoo') window.ldvLoadZoo?.();
 if(id==='deltagare') window.ldvLoadParticipants?.();
}
function mayOpenPage(id) {
 return appPages.has(id) && !document.getElementById('ldv-gate') &&
  (id==='minprofil' || document.getElementById('minprofil').hidden || window.ldvMayLeaveProfile?.()!==false);
}
function startPageHistory() {
 history.scrollRestoration="manual";
 const saved=history.state?.ldvPage;
 currentEntry=saved && appPages.has(saved.id) && Number.isInteger(saved.position) ? saved : {id:'hem',position:0};
 history.replaceState({...history.state,ldvPage:currentEntry},'');
 if(currentEntry.id!=='hem') displayPage(currentEntry.id);
}
function show(id) {
 if(!mayOpenPage(id) || !currentEntry) return;
 if(currentEntry.id!==id) {
  const next={id,position:currentEntry.position+1};
  entryScroll.set(currentEntry.position,window.scrollY);
  entryScroll.delete(next.position);
  history.pushState({...history.state,ldvPage:next},'');
  currentEntry=next;
 }
 displayPage(id);
}
window.addEventListener('popstate',event=>{
 const entry=event.state?.ldvPage;
 if(!currentEntry || !entry || !appPages.has(entry.id) || !Number.isInteger(entry.position) || document.getElementById('ldv-gate')) return;
 if(entry.position===currentEntry.position && entry.id===currentEntry.id) return;
 if(!mayOpenPage(entry.id)) {
  history.go(currentEntry.position-entry.position);
  return;
 }
 entryScroll.set(currentEntry.position,window.scrollY);
 currentEntry=entry;
 displayPage(entry.id,entryScroll.get(entry.position) ?? 0);
});
document.querySelectorAll('.nav button,.ldv-primary-nav button[data-page]').forEach(b=>b.onclick=()=>show(b.dataset.page));
window.show=show;
document.querySelectorAll('#omldv .ldv-about-item').forEach(item=>{const trigger=item.querySelector('.ldv-about-trigger');trigger.addEventListener('click',()=>{const wasOpen=trigger.getAttribute('aria-expanded')==='true';document.querySelectorAll('#omldv .ldv-about-item').forEach(other=>{other.classList.remove('ldv-about-open');other.querySelector('.ldv-about-trigger').setAttribute('aria-expanded','false');other.querySelector('.ldv-about-body').hidden=true});if(!wasOpen){item.classList.add('ldv-about-open');trigger.setAttribute('aria-expanded','true');item.querySelector('.ldv-about-body').hidden=false}})});

export {show,startPageHistory};
