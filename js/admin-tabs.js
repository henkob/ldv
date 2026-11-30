(function () {
 const version=new URL(document.currentScript.src).searchParams.get('v')||'';
 for(const node of document.querySelectorAll('.admin-version'))node.textContent='Version '+version;
 document.getElementById('ldv-admin-auth-version').textContent='v'+version;
 const labels = {overview:'Översikt',participants:'Deltagare',rooms:'Rum',settings:'Resor',add:'Ny deltagare','profile-views':'Statistik',zoo:'Who is Who in the Zoo'};
 for (const name of ['participants','rooms']) {
  document.getElementById('ldv-pane-'+name).append(document.getElementById(name+'-section'));
 }
 function activate(name, focus, part) {
  if (!Object.hasOwn(labels,name)) return;
  Object.keys(labels).forEach(key => { document.getElementById('ldv-pane-'+key).hidden = key !== name; });
  const settings=document.getElementById('ldv-pane-settings');
  settings.dataset.mode=name==='settings' && ['program','notices','travel','access'].includes(part) ? part : name==='settings' ? 'trips' : '';
  if(settings.dataset.mode==='notices')document.getElementById('notice-panel').dispatchEvent(new Event('open'));
  if(settings.dataset.mode==='travel'){document.getElementById('itinerary-editor').open=true;document.getElementById('itinerary-load').click();}
  if(settings.dataset.mode==='program')document.getElementById('program-panel').dispatchEvent(new Event('open'));
  const parent = name === 'add' ? 'participants' : name;
  const dock=[...document.querySelectorAll('.ldv-admin-dock button[data-admin-view]')];
  const own=dock.find(button=>button.dataset.adminView===parent && (parent!=='settings' || button.dataset.itineraryPart===part));
  for (const button of document.querySelectorAll('.ldv-admin-dock button')) {
   if (button===own || (!own && button.id==='admin-more-toggle')) button.setAttribute('aria-current','page');
   else button.removeAttribute('aria-current');
  }
  const title = document.getElementById('admin-view-title');
  title.textContent = part === 'program' ? 'Veckoprogram' : part === 'notices' ? 'Viktiga meddelanden' : part === 'travel' ? 'Reseinformation' : part === 'access' ? 'Åtkomst till appen' : labels[name];
  document.getElementById('admin-active-trip').hidden = name !== 'overview';
  document.getElementById('selected-trip-title').hidden = name === 'overview';
  if (name === 'profile-views') document.getElementById('ldv-pane-profile-views').dispatchEvent(new Event('profile-views-open'));
  if (name === 'zoo') document.getElementById('ldv-pane-zoo').dispatchEvent(new Event('zoo-open'));
  if (name === 'overview') document.getElementById('ldv-pane-overview').dispatchEvent(new Event('overview-open'));
  if (focus) { window.scrollTo(0,0); title.focus({preventScroll:true}); }
  route={name,part:settings.dataset.mode==='trips'?undefined:part};
 }
 const routeHash=(name,part)=>name==='overview'?'':'#'+name+(part?'/'+part:'');
 function readRoute(){const m=/^#([a-z-]+)(?:\/([a-z]+))?$/.exec(location.hash);return m&&Object.hasOwn(labels,m[1])?{name:m[1],part:m[2]}:null;}
 function remember(name,part){const hash=routeHash(name,part);if(location.hash!==hash)history.replaceState(history.state,'',location.pathname+location.search+hash);}
 let route={name:'overview'};
 // Osparade ändringar markeras med data-unsaved av respektive redigeringsvy.
 function confirmLeave(){
  const dirty=document.querySelector('#ldv-pane-settings [data-unsaved]');
  if(!dirty)return true;
  if(!confirm('Du har osparade ändringar i '+dirty.getAttribute('aria-label')+'.\n\nOK lämnar utan att spara. Avbryt låter dig stanna kvar med ändringarna.'))return false;
  for(const node of document.querySelectorAll('#ldv-pane-settings [data-unsaved]'))node.removeAttribute('data-unsaved');
  return true;
 }
 window.ldvAdminConfirmLeave=confirmLeave;
 addEventListener('beforeunload',event=>{if(document.querySelector('#ldv-pane-settings [data-unsaved]')){event.preventDefault();event.returnValue='';}});
 const toggle=document.getElementById('admin-more-toggle'),sheet=document.getElementById('admin-more-sheet'),backdrop=document.getElementById('admin-more-backdrop'),close=document.getElementById('admin-more-close');
 function menu(open,restore=true){for(const node of [sheet,backdrop,close])node.classList.toggle('open',open);sheet.inert=close.inert=!open;close.hidden=!open;toggle.setAttribute('aria-expanded',String(open));if(open)sheet.querySelector('button:not(:disabled),a[href]').focus();else if(restore)toggle.focus();}
 toggle.addEventListener('click',()=>menu(sheet.inert));
 close.addEventListener('click',()=>menu(false));
 backdrop.addEventListener('click',()=>menu(false));
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!sheet.inert){e.preventDefault();menu(false);}});
 // Om admin: version, miljö, inloggning och vald resa i en dialog.
 const about=document.getElementById('admin-about-dialog');
 document.getElementById('admin-about').addEventListener('click',()=>{
  menu(false,false);
  // Miljön sätts av supabase-client.mjs utifrån adressen.
  const host=location.hostname,env=document.documentElement.dataset.ldvEnv;
  document.getElementById('admin-about-version').textContent=version;
  document.getElementById('admin-about-env').textContent=(env==='production'?'Produktion':env==='test'?'Testmiljö':'Okänd')+' ('+host+')';
  document.getElementById('admin-about-user').textContent=(document.getElementById('who').textContent||'').replace(/^Inloggad som /,'')||'Okänd';
  const trip=document.getElementById('trip');
  document.getElementById('admin-about-trip').textContent=trip.value?trip.selectedOptions[0].textContent:'Ingen resa vald';
  about.showModal();
 });
 document.getElementById('admin-about-close').addEventListener('click',()=>about.close());
 about.addEventListener('close',()=>toggle.focus());
 sheet.querySelectorAll('a[href]').forEach(link=>link.addEventListener('click',()=>menu(false,false)));
 sheet.querySelector('#logout').addEventListener('click',()=>menu(false,false));
 document.querySelectorAll('[data-admin-view]').forEach(button => button.addEventListener('click',() => {
  if(!sheet.inert)menu(false,false);
  if(!confirmLeave())return;
  activate(button.dataset.adminView,true,button.dataset.itineraryPart);
  remember(route.name,route.part);
  if(['program','notices','travel'].includes(button.dataset.itineraryPart))return;
  const target=document.getElementById(button.dataset.adminTarget||'');
  if (!target) return;
  if(target.tagName==='DETAILS') target.open=true;
  if(button.dataset.itineraryPart && button.dataset.itineraryPart!=='access'){
    const part=button.dataset.itineraryPart;
    const host=document.getElementById('itinerary-fields');
    host.dataset.shortcutPart=part;
    const section=host.querySelector('[data-itinerary-section="'+part+'"]');
    if(section){if(part!=='notices')section.scrollIntoView({block:'start'});return;}
    document.getElementById('itinerary-load').focus();
  } else {target.scrollIntoView({block:'start'});if(target.tagName==='SELECT')target.focus({preventScroll:true});}
 }));
 activate('overview',false);
 // Restore the view from the address after reload, once the admin data has been read.
 const saved=readRoute();
 if(saved)document.addEventListener('ldv-admin-ready',()=>{activate(saved.name,false,saved.part);const target=saved.name==='settings'&&saved.part==='access'?document.getElementById('access-period'):null;if(target)target.open=true;},{once:true});
})();
