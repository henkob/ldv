export function initAdminDashboard(client, el, tripLabel) {
  const range = el('dashboard-profile-range');
  const list = el('dashboard-profile-list');
  const status = el('dashboard-profile-status');
  const dateFormat = new Intl.DateTimeFormat('sv-SE', {
    timeZone:'Europe/Stockholm', year:'numeric', month:'2-digit', day:'2-digit'
  });
  let rows = [];
  let request = 0;
  function render() {
    const today = dateFormat.format(new Date());
    const totals = new Map();
    for (const row of rows) {
      if (range.value === 'today' && row.view_day !== today) continue;
      const total = totals.get(row.person_id) ?? {name:row.profile_name, views:0};
      total.views += Number(row.views);
      totals.set(row.person_id,total);
    }
    const leaders = [...totals.values()].sort((a,b)=>b.views-a.views || a.name.localeCompare(b.name,'sv')).slice(0,5);
    status.textContent = leaders.length ? '' : 'Inga profilbesök har registrerats för perioden.';
    list.replaceChildren(...leaders.map(({name,views})=>{
      const item = document.createElement('li');
      item.textContent = name+' · '+views;
      return item;
    }));
  }
  range.addEventListener('change',render);
  async function loadProfiles() {
    const id = el('trip').value;
    const token = ++request;
    rows = [];
    list.replaceChildren();
    range.disabled = true;
    status.textContent = id ? 'Läser profilbesök …' : 'Välj en arbetsresa.';
    if (!id) return;
    const {data,error} = await client.rpc('ldv_admin_profile_views',{p_trip_id:id});
    if (token !== request) return;
    if (error) {
      status.textContent = 'Profilbesöken kunde inte hämtas.';
      return;
    }
    rows = data ?? [];
    range.disabled = false;
    render();
  }
  el('trip').addEventListener('change',loadProfiles);
  return {
    load(current,trips) {
      const active = trips.find(trip=>String(trip.id)===String(current?.active_trip_id));
      el('dashboard-active').textContent = active ? tripLabel(active.year+' – '+active.destination) : 'Ingen aktiv resa';
      el('dashboard-dates').textContent = '';
      el('dashboard-dates').dataset.tripId = String(active?.id ?? '');
      el('dashboard-access').textContent = current?.is_open ? 'Öppen' : 'Stängd';
      void loadProfiles();
    }
  };
}
