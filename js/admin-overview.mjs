// Översikten: status på puffarna bara när något behöver göras, och vilken resa deltagarna ser.
// Läser samma källor som respektive vy. Inga skrivningar.
import {normalize as normalizeTravel} from './admin-itinerary.mjs?v=3.217';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const byDate = list => [...(list ?? [])].sort((a, b) => String(a.date).localeCompare(String(b.date)));
const viennaNow = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Vienna',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date()).map(x => [x.type, x.value]));
  return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute;
};

export function initOverviewStatus(supabase, el) {
  const pane = el('ldv-pane-overview');
  let request = 0;

  function show(key, text, state = 'action') {
    const node = pane.querySelector('[data-tile-status="'+key+'"]');
    if (!node) return;
    node.textContent = text || '';
    node.dataset.state = state;
    node.hidden = !text;
  }
  const clearAll = () => pane.querySelectorAll('[data-tile-status]').forEach(node => { node.hidden = true; node.textContent = ''; delete node.dataset.state; });
  // Zoo-översikten innehåller hela topplistan. Den ändras långsamt och läses högst en gång per minut och resa.
  const zooCache = new Map();

  // Antal utan rum räknas redan av rumsvyn i #dashboard-rooms.
  const unplaced = el('dashboard-rooms');
  const showUnplaced = () => { const n = Number(unplaced.textContent); show('rooms', n > 0 ? n+' utan rum' : ''); };
  new MutationObserver(showUnplaced).observe(unplaced, {childList: true, characterData: true, subtree: true});

  async function call(name, params) {
    const {data, error} = await supabase.rpc(name, params);
    if (error) throw error;
    return data;
  }
  const itinerary = (trip, action) => call('ldv_v3_itinerary', {p_trip: trip, p_action: action});

  async function refresh() {
    const token = ++request, trip = Number(el('trip').value);
    clearAll();
    showUnplaced();
    tripNote();
    if (!trip) return;
    const current = () => token === request && trip === Number(el('trip').value);
    // Publicerat innehåll behövs av både program och reseinformation. Det läses en gång.
    let readOnce;
    const published = () => (readOnce ??= itinerary(trip, 'read'));
    const tasks = {
      async notices() {
        const records = await itinerary(trip, 'notices');
        const waiting = (records ?? []).filter(r => r.draft && (!r.published || r.draft.level !== r.published.level || r.draft.text !== r.published.text)).length;
        return waiting ? (waiting === 1 ? '1 utkast ej publicerat' : waiting+' utkast ej publicerade') : '';
      },
      async program() {
        const [draft, read] = await Promise.all([itinerary(trip, 'program_draft'), published()]);
        const days = draft?.program ?? [], live = read?.program ?? [];
        if (!live.length) return days.length ? 'Utkast ej publicerat' : '';
        return same(byDate(days), byDate(live)) ? '' : 'Ändrat, ej publicerat';
      },
      async travel() {
        const [draft, read] = await Promise.all([itinerary(trip, 'travel_draft'), published()]);
        const own = normalizeTravel(draft?.travel ?? {}), live = normalizeTravel(read?.travel ?? {});
        if (same(own, live)) return '';
        return Object.keys(live).length ? 'Ändrat, ej publicerat' : 'Utkast ej publicerat';
      },
      async 'publish-rooms'() {
        const data = await call('ldv_v3_admin_room_preview', {p_trip: trip});
        const rooms = Array.isArray(data?.rooms) ? data.rooms : (data?.pairs ?? []);
        return rooms.length && !data.published_at ? 'Ej publicerat' : '';
      },
      async access() {
        const [period, status] = await Promise.all([call('ldv_v3_admin_get_period', {p_trip: trip}), call('ldv_access_status')]);
        const row = status?.[0], open = Boolean(row?.is_open) && String(row?.active_trip_id) === String(trip);
        const now = viennaNow();
        // Bara när appen borde vara öppen: aktuell resa och inom en sparad period.
        const inPeriod = period?.mode === 'scheduled' && period.opens && period.closes && now >= period.opens && now < period.closes;
        return period?.active && inPeriod && !open ? 'Stängd under öppningsperioden' : '';
      },
      async zoo() {
        const cached = zooCache.get(trip);
        const data = cached && Date.now() - cached.at < 60000 ? cached.data : await call('ldv_v3_admin_zoo_overview', {p_trip: trip});
        if (!cached || cached.data !== data) zooCache.set(trip, {at: Date.now(), data});
        if (data?.phase !== 'ongoing') return '';
        const rounds = data.rounds ?? [], open = rounds.filter(r => r.isUnlocked).length;
        return 'Pågår, omgång '+open+' av '+rounds.length;
      }
    };
    await Promise.all(Object.entries(tasks).map(async ([key, task]) => {
      // Ett fel visas på puffen. En puff utan etikett betyder att inget behöver göras.
      try { const text = await task(); if (current()) show(key, text); } catch { if (current()) show(key, 'Status kunde inte läsas', 'error'); }
    }));
  }

  // Visar när admin arbetar med en annan resa än den deltagarna ser.
  function tripNote() {
    const note = el('overview-trip-note'), title = el('selected-trip-title');
    const selected = el('trip').value, active = el('dashboard-active').textContent;
    const differs = Boolean(selected) && !title.classList.contains('is-active-trip');
    note.hidden = !differs;
    note.textContent = !differs ? '' : 'Du arbetar med '+title.textContent+'. '+(active && active !== 'Ingen aktiv resa' && !active.startsWith('Läser') ? 'Deltagarna ser '+active+'.' : 'Ingen resa är aktuell för deltagarna.');
  }

  pane.addEventListener('overview-open', refresh);
  el('trip').addEventListener('change', refresh);
  document.addEventListener('ldv-admin-ready', refresh);
  return {refresh};
}
