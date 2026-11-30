export function initProfileViews(supabase,el){
const profileViewsPane = el('ldv-pane-profile-views');
const statsMonthFormat = new Intl.DateTimeFormat('sv-SE', {month:'long', year:'numeric', timeZone:'UTC'});
const statsDayFormat = new Intl.DateTimeFormat('sv-SE', {dateStyle:'full', timeZone:'UTC'});
const profileViewCompare = (a,b) => b.views-a.views || a.name.localeCompare(b.name,'sv');
let profileViewsByDay = new Map();
let profileViewsMonth = '';
let selectedViewDay = '';
let profileViewsRequest = 0;

function selectProfileViewsDay(day) {
  selectedViewDay = day;
  for (const button of el('profile-views-calendar').querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.day === day));
  }
  el('profile-views-date').textContent = day
    ? statsDayFormat.format(new Date(day+'T00:00:00Z')) : 'Välj en dag';
  const rows = profileViewsByDay.get(day) || [];
  const items = [...rows].sort(profileViewCompare).map(row => {
    const item = document.createElement('li');
    item.textContent = row.name+': '+row.views;
    return item;
  });
  if (day && !items.length) {
    const item = document.createElement('li');
    item.textContent = 'Inga registrerade besök.';
    items.push(item);
  }
  el('profile-views-day-list').replaceChildren(...items);
}

function renderProfileViewsCalendar() {
  const start = new Date(profileViewsMonth+'-01T00:00:00Z');
  const [year,month] = [start.getUTCFullYear(),start.getUTCMonth()];
  el('profile-views-month').textContent = statsMonthFormat.format(start);
  const calendar = el('profile-views-calendar');
  calendar.replaceChildren();
  for (const label of ['Mån','Tis','Ons','Tor','Fre','Lör','Sön']) {
    const heading = document.createElement('span');
    heading.textContent = label;
    calendar.append(heading);
  }
  for (let i=0; i<(start.getUTCDay()+6)%7; i++) calendar.append(document.createElement('span'));
  for (let day=1; day<=new Date(Date.UTC(year,month+1,0)).getUTCDate(); day++) {
    const key = profileViewsMonth+'-'+String(day).padStart(2,'0');
    const views = (profileViewsByDay.get(key) || []).reduce((sum,row)=>sum+row.views,0);
    const button = document.createElement('button');
    const count = document.createElement('span');
    count.textContent = String(views);
    button.type = 'button';
    button.dataset.day = key;
    button.className = 'stats-day';
    button.dataset.ldvActionReady = '1';
    button.textContent = String(day);
    button.setAttribute('aria-label', statsDayFormat.format(new Date(key+'T00:00:00Z'))+': '+views+' besök');
    button.append(count);
    button.addEventListener('click',()=>selectProfileViewsDay(key));
    calendar.append(button);
  }
  selectProfileViewsDay(selectedViewDay.startsWith(profileViewsMonth+'-') ? selectedViewDay : '');
}

function moveProfileViewsMonth(offset) {
  const date = new Date(profileViewsMonth+'-01T00:00:00Z');
  date.setUTCMonth(date.getUTCMonth()+offset);
  profileViewsMonth = date.toISOString().slice(0,7);
  renderProfileViewsCalendar();
}

async function loadProfileViews() {
  const request = ++profileViewsRequest;
  const tripId = el('trip').value;
  const status = el('profile-views-status');
  profileViewsByDay = new Map();
  el('profile-views-prev').disabled = true;
  el('profile-views-next').disabled = true;
  el('profile-views-calendar').replaceChildren();
  el('profile-views-month').textContent = '';
  selectProfileViewsDay('');
  status.textContent = tripId ? 'Läser profilbesök …' : 'Välj en resa för att se statistiken.';
  if (!tripId) return;

  const {data,error} = await supabase.rpc('ldv_admin_profile_views',{p_trip_id:tripId});
  if (request !== profileViewsRequest) return;
  if (error) {
    status.textContent = 'Profilbesöken kunde inte läsas. Försök igen.';
    return;
  }
  for (const record of data || []) {
    if (!record.view_day) continue;
    const day = profileViewsByDay.get(record.view_day) || [];
    day.push({name:record.profile_name, views:Number(record.views)});
    profileViewsByDay.set(record.view_day,day);
  }
  status.textContent = profileViewsByDay.size
    ? ''
    : 'Inga profilbesök har registrerats för resan ännu.';
  const today = new Intl.DateTimeFormat('sv-SE',{dateStyle:'short',timeZone:'Europe/Stockholm'}).format(new Date());
  selectedViewDay = [...profileViewsByDay.keys()].sort().at(-1) || today;
  profileViewsMonth = selectedViewDay.slice(0,7);
  el('profile-views-prev').disabled = false;
  el('profile-views-next').disabled = false;
  renderProfileViewsCalendar();
}

const signInDate = new Intl.DateTimeFormat('sv-SE',{day:'numeric',month:'short',year:'numeric',timeZone:'Europe/Stockholm'});
const signInClock = new Intl.DateTimeFormat('sv-SE',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Europe/Stockholm'});
const signInText = value => signInDate.format(new Date(value)).replace(/\./g,'')+' kl. '+signInClock.format(new Date(value)).replace(':','.');
let peopleRequest = 0;
function summaryRow(list, term, count, total) {
  const dt = document.createElement('dt'), dd = document.createElement('dd');
  dt.textContent = term; dd.textContent = count+' av '+total;
  list.append(dt, dd);
}
// Statistik per deltagare: inloggning, ifylld profil, Zoo och profilbesök.
async function loadPeople() {
  const request = ++peopleRequest;
  const tripId = Number(el('trip').value);
  const status = el('stats-people-status'), table = el('stats-people-table'), body = el('stats-people');
  body.replaceChildren(); el('stats-summary').replaceChildren(); table.hidden = true;
  status.textContent = tripId ? 'Läser deltagarna …' : 'Välj en resa.';
  if (!tripId) return;
  const {data,error} = await supabase.rpc('ldv_v3_admin_participant_status',{p_trip:tripId});
  if (request !== peopleRequest) return;
  if (error) { status.textContent = 'Deltagarna kunde inte läsas. Försök igen.'; return; }
  const rows = data || [], total = rows.length;
  if (!total) { status.textContent = 'Resan har inga bekräftade deltagare.'; return; }
  const count = test => rows.filter(test).length;
  const summary = el('stats-summary');
  // Senaste inloggning gäller kontot. Den jämförs med när appen öppnade för resan, när det är känt.
  const opens = rows.find(r => r.appOpensAt)?.appOpensAt;
  if (opens) summaryRow(summary,'Har loggat in sedan appen öppnade '+signInDate.format(new Date(opens)).replace(/\./g,''),count(r=>r.signedInSinceOpening===true),total);
  else summaryRow(summary,'Har loggat in någon gång',count(r=>r.lastSignInAt),total);
  summaryRow(summary,'Har bild',count(r=>r.hasPhoto),total);
  summaryRow(summary,'Har presentation',count(r=>r.hasPresentation),total);
  summaryRow(summary,'Har skidkläder',count(r=>r.hasClothes),total);
  summaryRow(summary,'Har börjat i Zoo',count(r=>r.zooAnswers>0),total);
  const yes = value => value ? 'Ja' : 'Nej';
  for (const row of rows) {
    const tr = body.insertRow();
    const name = document.createElement('th'); name.scope = 'row'; name.textContent = row.name; tr.append(name);
    const login = tr.insertCell();
    login.textContent = row.lastSignInAt ? signInText(row.lastSignInAt)+(row.signedInSinceOpening===false ? ' (före öppningen)' : '') : row.hasLogin ? 'Konto, aldrig inloggad' : 'Inget konto';
    for (const value of [row.hasPhoto,row.hasPresentation,row.hasClothes]) { const td = tr.insertCell(); td.textContent = yes(value); td.dataset.value = String(Boolean(value)); }
    tr.insertCell().textContent = row.zooAnswers ? row.zooAnswers+' svar' : 'Nej';
    tr.insertCell().textContent = String(row.profileViews);
  }
  table.hidden = false;
  status.textContent = '';
}

profileViewsPane.addEventListener('profile-views-open',loadProfileViews);
profileViewsPane.addEventListener('profile-views-open',loadPeople);
el('profile-views-refresh').addEventListener('click',()=>{loadProfileViews();loadPeople();});
el('profile-views-prev').addEventListener('click',()=>moveProfileViewsMonth(-1));
el('profile-views-next').addEventListener('click',()=>moveProfileViewsMonth(1));
el('trip').addEventListener('change',()=>{if (!profileViewsPane.hidden) {loadProfileViews();loadPeople();}});

}
