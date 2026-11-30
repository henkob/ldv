// Rum: placering, ömsesidiga rumskompisar och publicering för deltagarna.
export function initAdminRooms({supabase, el, say, getPeople, getSelection, avatarFallback, loadAvatar}) {
  let roomCache = new Map();
  let roomPreview = null, previewRequest = 0, published = false, lastTrigger = null;
  const name = p => p.first_name + ' ' + p.last_name;
  const icon = id => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', '#admin-icon-' + id);
    svg.append(use);
    return svg;
  };

  function showState(state) {
    const badge = el('rooms-state');
    badge.hidden = !state;
    if (!state) return;
    badge.dataset.state = state;
    badge.querySelector('use').setAttribute('href', state === 'published' ? '#admin-icon-preview' : '#admin-icon-edit');
    badge.querySelector('span').textContent = state === 'published' ? 'Visas för deltagarna' : 'Inte publicerat';
  }
  function resetPublication() {
    ++previewRequest;
    roomPreview = null; published = false;
    el('rooms-pair-preview').replaceChildren();
    el('rooms-pair-count').textContent = '0';
    el('rooms-pairs').hidden = true;
    el('rooms-publish-status').textContent = '';
    el('rooms-publish').hidden = true;
    el('rooms-unpublish').hidden = true;
    showState(null);
  }
  // Statusen läses automatiskt med den befintliga förhandsgranskningen.
  async function loadPublication() {
    resetPublication();
    const trip = Number(el('trip').value), request = previewRequest;
    if (!trip) return;
    const {data, error} = await supabase.rpc('ldv_v3_admin_room_preview', {p_trip: trip});
    if (request !== previewRequest) return;
    if (error) { el('rooms-publish-status').textContent = 'Publiceringsstatus kunde inte läsas.'; return; }
    roomPreview = {trip, revision: data.revision};
    published = Boolean(data.published_at);
    // Nyare databas skickar rooms med rumsnummer. Äldre skickar bara pairs.
    const rooms = Array.isArray(data.rooms) ? data.rooms : (data.pairs ?? []).map(people => ({label: null, people}));
    for (const room of rooms) {
      const row = document.createElement('li');
      row.textContent = (room.label ? 'Rum ' + room.label : 'Utan rumsnummer') + ': ' + room.people.join(', ');
      el('rooms-pair-preview').append(row);
    }
    el('rooms-pair-count').textContent = String(rooms.length);
    el('rooms-pairs').hidden = !rooms.length;
    showState(published ? 'published' : rooms.length ? 'draft' : null);
    el('rooms-publish-status').textContent = published ? '' : !rooms.length ? 'Inga rum att publicera ännu.' : data.has_return ? '' : 'Ange hemkomst under Deltagarappen innan du publicerar.';
    el('rooms-publish').hidden = published || !data.has_return || !rooms.length;
    el('rooms-unpublish').hidden = !published;
  }
  async function publishRoomSelection(publish) {
    const preview = roomPreview;
    if (!preview || preview.trip !== Number(el('trip').value)) return;
    if (!confirm(publish ? 'Publicera rumskamraterna för deltagarna på vald resa?' : 'Dölj rumskamraterna för deltagarna på vald resa?')) return;
    const {error} = await supabase.rpc('ldv_v3_admin_publish_rooms', {p_trip: preview.trip, p_revision: preview.revision, p_publish: publish});
    await loadPublication();
    el('rooms-publish-status').textContent = error ? error.message : publish ? 'Rumskamraterna är publicerade.' : 'Rumskamraterna är dolda.';
  }
  el('trip').addEventListener('change', resetPublication);
  el('rooms-publish').addEventListener('click', () => publishRoomSelection(true));
  el('rooms-unpublish').addEventListener('click', () => publishRoomSelection(false));

  function stat(list, label, value) {
    const wrap = document.createElement('div');
    const dt = document.createElement('dt'); dt.textContent = label;
    const dd = document.createElement('dd'); dd.textContent = value;
    wrap.append(dt, dd); list.append(wrap);
  }
  async function loadRooms() {
    const tripId = Number(el('trip').value), list = el('rooms-list'), summary = el('rooms-summary');
    list.replaceChildren(); summary.replaceChildren(); roomCache = new Map(); closeRoom(false);
    if (!tripId) return;
    const {data, error} = await supabase.rpc('ldv_admin_rooms', {p_trip_id: tripId});
    if (tripId !== Number(el('trip').value)) return;
    if (error) { list.textContent = 'Kunde inte läsa rum. Kör migration 007 i Supabase först.'; return; }
    roomCache = new Map((data ?? []).map(r => [r.person_id, r]));
    loadPublication();
    const participants = getPeople().filter(p => getSelection().has(p.id));
    const byId = new Map(participants.map(p => [p.id, p]));
    const mateOf = id => roomCache.get(id)?.roommate_person_id || null;
    const labelOf = id => roomCache.get(id)?.room_label?.trim().toLocaleLowerCase('sv') || '';
    const roomSize = new Map();
    for (const p of participants) if (labelOf(p.id)) roomSize.set(labelOf(p.id), (roomSize.get(labelOf(p.id)) ?? 0) + 1);
    const mutualWithoutLabel = id => { const mate = mateOf(id); return Boolean(mate && byId.has(mate) && mateOf(mate) === id && !labelOf(id) && !labelOf(mate)); };
    // Samma regel som databasen: rumsnummer med minst två, annars ömsesidigt par utan nummer.
    const shown = [...roomSize.values()].filter(n => n >= 2).length + participants.filter(p => mutualWithoutLabel(p.id) && p.id < mateOf(p.id)).length;
    const groups = new Map(), unassigned = [];
    for (const p of participants) {
      const room = roomCache.get(p.id), label = room?.room_label?.trim(), mate = mateOf(p.id);
      if (!label && !mate) { unassigned.push(p); continue; }
      const key = label ? 'room:' + label.toLocaleLowerCase('sv') : 'pair:' + [p.id, mate].filter(Boolean).sort().join(':');
      if (!groups.has(key)) groups.set(key, {title: label ? 'Rum ' + label : 'Rum utan nummer', people: []});
      groups.get(key).people.push(p);
    }
    const sorted = [...groups.values()].sort((a, b) => a.title.localeCompare(b.title, 'sv', {numeric: true}));
    el('dashboard-rooms').textContent = String(unassigned.length);
    stat(summary, 'Placerade', (participants.length - unassigned.length) + ' av ' + participants.length);
    stat(summary, 'Utan placering', String(unassigned.length));
    stat(summary, 'Rum som visas', String(shown));

    function addPerson(parent, p) {
      const row = document.createElement('div'); row.className = 'room-entry';
      const avatar = document.createElement('img'); avatar.className = 'avatar avatar-small room-avatar'; avatar.alt = ''; avatar.loading = 'lazy'; avatar.src = avatarFallback(p); loadAvatar(p.id, avatar);
      const text = document.createElement('div'); text.className = 'room-person';
      const label = document.createElement('span'); label.textContent = name(p);
      text.append(label);
      const mate = mateOf(p.id);
      let warning = '';
      const roomKey = labelOf(p.id);
      if (roomKey && roomSize.get(roomKey) === 1) warning = 'Ensam i rummet. Visas inte för deltagarna förrän fler har samma rumsnummer.';
      else if (!roomKey && mate && !byId.has(mate)) warning = 'Rumskompisen finns inte i deltagarlistan.';
      else if (!roomKey && mate && labelOf(mate)) warning = 'Saknar rumsnummer men ' + name(byId.get(mate)) + ' har rum ' + roomCache.get(mate).room_label.trim() + '. Ange samma rumsnummer.';
      else if (!roomKey && mate && mateOf(mate) !== p.id) warning = name(byId.get(mate)) + ' har inte valt ' + name(p) + '. Visas inte för deltagarna.';
      if (warning) { const note = document.createElement('small'); note.className = 'room-note'; note.textContent = warning; text.append(note); }
      const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'admin-action secondary room-edit';
      const span = document.createElement('span'); span.textContent = 'Ändra';
      btn.append(icon('edit'), span);
      btn.setAttribute('aria-label', 'Ändra rum för ' + name(p));
      btn.onclick = () => editRoom(p.id, btn);
      row.append(avatar, text, btn); parent.append(row);
    }
    function addGroup(title, count, people, todo = false) {
      const section = document.createElement('section'); section.className = 'admin-card room-group' + (todo ? ' room-group-todo' : '');
      const heading = document.createElement('h2'); heading.textContent = title;
      const meta = document.createElement('span'); meta.className = 'room-count'; meta.textContent = count;
      heading.append(' ', meta);
      section.append(heading);
      people.forEach(p => addPerson(section, p));
      list.append(section);
    }
    if (unassigned.length) addGroup('Saknar rumsplacering', unassigned.length + (unassigned.length === 1 ? ' person' : ' personer'), unassigned, true);
    for (const group of sorted) addGroup(group.title, group.people.length + (group.people.length === 1 ? ' person' : ' personer'), group.people);
    if (!participants.length) list.textContent = 'Inga deltagare markerade för den här resan.';
  }

  function updateRoomNote() {
    const id = el('room-person').value, label = el('room-label').value.trim().toLocaleLowerCase('sv');
    const others = label ? getPeople().filter(x => x.id !== id && getSelection().has(x.id) && roomCache.get(x.id)?.room_label?.trim().toLocaleLowerCase('sv') === label) : [];
    el('room-members').textContent = !label ? 'Ange rumsnummer. Alla med samma rumsnummer ser varandra som rumskamrater.' : others.length ? 'I rummet finns redan: ' + others.map(name).join(', ') + '.' : 'Ingen annan har det här rumsnumret ännu.';
  }
  function updatePairNote() {
    updateRoomNote();
    const id = el('room-person').value, mate = el('room-mate').value, previous = roomCache.get(id)?.roommate_person_id || '';
    const person = getPeople().find(x => x.id === id), other = getPeople().find(x => x.id === (mate || previous));
    el('room-pair-wrap').hidden = !other;
    if (!other) return;
    const label = el('room-label').value.trim();
    el('room-pair-note').textContent = mate
      ? name(other) + ' får ' + (label ? 'rum ' + label : 'samma rum') + ' och ' + name(person) + ' som rumskompis.'
      : 'Kopplingen tas bort även hos ' + name(other) + '.';
  }
  function editRoom(id, trigger) {
    const p = getPeople().find(x => x.id === id); if (!p) return;
    lastTrigger = trigger ?? null;
    el('room-person').value = id; el('room-editor-title').textContent = 'Rum för ' + name(p);
    el('room-label').value = roomCache.get(id)?.room_label ?? '';
    const mates = getPeople().filter(x => getSelection().has(x.id) && x.id !== id);
    el('room-mate').replaceChildren(new Option('Ingen vald', ''), ...mates.map(x => new Option(name(x), x.id)));
    el('room-mate').value = roomCache.get(id)?.roommate_person_id ?? '';
    el('room-pair').checked = true;
    el('room-warning').hidden = !published;
    updatePairNote();
    el('room-overlay').classList.remove('hidden'); document.body.classList.add('profile-modal-open'); el('room-label').focus();
  }
  function closeRoom(restore = true) {
    const open = !el('room-overlay').classList.contains('hidden');
    el('room-overlay').classList.add('hidden'); document.body.classList.remove('profile-modal-open');
    if (open && restore && lastTrigger?.isConnected) lastTrigger.focus();
  }
  el('room-mate').addEventListener('change', updatePairNote);
  el('room-label').addEventListener('input', updatePairNote);
  el('room-cancel').onclick = () => closeRoom(); el('room-close').onclick = () => closeRoom();
  el('room-overlay').addEventListener('click', e => { if (e.target === el('room-overlay')) closeRoom(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !el('room-overlay').classList.contains('hidden')) closeRoom(); });
  el('room-form').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = el('room-form').querySelector('[type=submit]'); btn.disabled = true;
    const trip = Number(el('trip').value), id = el('room-person').value, mate = el('room-mate').value || null, label = el('room-label').value.trim();
    const previous = roomCache.get(id)?.roommate_person_id || null;
    const set = (person, roommate, room) => supabase.rpc('ldv_admin_set_room', {p_trip_id: trip, p_person_id: person, p_roommate_id: roommate, p_room_label: room});
    const calls = [[id, mate, label]];
    if (el('room-pair').checked) {
      if (mate) calls.push([mate, id, label]);
      if (previous && previous !== mate && roomCache.get(previous)?.roommate_person_id === id) calls.push([previous, null, roomCache.get(previous)?.room_label ?? '']);
    }
    let error = null;
    for (const call of calls) { ({error} = await set(...call)); if (error) break; }
    btn.disabled = false;
    if (error) { say('Kunde inte spara rummet: ' + error.message, true); await loadRooms(); return; }
    closeRoom(false);
    say(published ? 'Rumsfördelningen är sparad. Publicera igen för att deltagarna ska se rumskamraterna.' : 'Rumsfördelningen är sparad.');
    await loadRooms();
    const again = [...el('rooms-list').querySelectorAll('.room-edit')].find(b => b.getAttribute('aria-label') === lastTrigger?.getAttribute('aria-label'));
    (again ?? el('rooms-list').querySelector('.room-edit'))?.focus();
  });
  return loadRooms;
}
