(function(){
 // Testbanderollen visas bara utanför produktionens adresser.
 const banner=document.getElementById('ldv-env-banner');
 if(banner&&['ldv.nu','www.ldv.nu'].indexOf(String(location.hostname).toLowerCase())<0)banner.hidden=false;
 const status=document.getElementById('status');
 const content=document.getElementById('content');
 function updateHeading() {
  const title = navigator.onLine ? 'Sparad reseinformation' : 'Du är offline';
  document.getElementById('reading-title').textContent = title;
  document.title = title + ' · LDV';
 }
 window.addEventListener('offline',updateHeading);
 window.addEventListener('online',updateHeading);
 function render() {
  updateHeading();
  const intro=document.getElementById('reading-intro');
  intro.hidden=true;
  content.replaceChildren();
  try {
   const data=JSON.parse(localStorage.getItem('ldv-public-itinerary-v1'));
   if (!data) {status.textContent='Den här webbläsaren saknar en sparad resekopia. Öppna LDV med internetanslutning och logga in som deltagare för att spara en kopia.';return}
   const stamp=new Intl.DateTimeFormat('sv-SE',{dateStyle:'long',timeStyle:'short',timeZone:'Europe/Stockholm'}).format(new Date(data.saved));
   const fragment=document.createDocumentFragment();
   const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Vienna',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
   const first=data.program[0]?.date;
   const last=data.program[data.program.length-1]?.date;
   let featured, label;
   if (first && today < first) {
    featured=data.travel.find(row=>row.key==='utresa');
    label='Inför avresan';
   } else if (last && today===last) {
    featured=data.travel.find(row=>row.key==='hemresa');
    label='Dags för hemresa';
   } else {
    featured=data.program.find(row=>row.date===today);
    label='Dagens program';
   }
   const groups=[];
   if (featured) groups.push([label,[featured]]);
   groups.push(['Program',data.program.filter(row=>row!==featured)],['Praktisk reseinformation',data.travel.filter(row=>row!==featured)]);
   for (const [heading,rows] of groups) {
    const h=document.createElement('h2');h.textContent=heading;fragment.append(h);
    for (const row of rows) {
     const box=document.createElement('details');box.open=row===featured;
     const title=document.createElement('summary');title.textContent=row.title;box.append(title);
     for (const line of [row.subtitle,...row.lines].filter(Boolean)) {
      const p=document.createElement('p');p.textContent=line;box.append(p);
     }
     fragment.append(box);
    }
   }
   intro.hidden=false;
   status.textContent=data.trip+' · Senast sparat '+stamp+' (svensk tid).';
   content.append(fragment);
  } catch {status.textContent='Resekopian kunde inte läsas. Öppna LDV med internetanslutning för att hämta en ny kopia.'}
 }
 render();
 window.addEventListener('pageshow',render);
 window.addEventListener('storage',event=>{if(!event.key||event.key==='ldv-public-itinerary-v1')render()});
})();
