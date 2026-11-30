// Who is Who in the Zoo: status, omgångar, topplista, inte börjat och svar nära rätt namn.
// Läser bara via ldv_v3_admin_zoo_overview. Regler och poäng ändras inte här.
const dateFormat = new Intl.DateTimeFormat('sv-SE',{weekday:'long',day:'numeric',month:'long',timeZone:'Europe/Stockholm'});
const clockFormat = new Intl.DateTimeFormat('sv-SE',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Europe/Stockholm'});
const dayFormat = new Intl.DateTimeFormat('sv-SE',{weekday:'short',day:'numeric',month:'short',timeZone:'Europe/Stockholm'});
const when = value => value ? dateFormat.format(new Date(value))+' kl. '+clockFormat.format(new Date(value)).replace(':','.') : '';
const day = value => value ? dayFormat.format(new Date(value)).replace(/\./g,'') : '';
const BADGE = {
  ongoing:['published','#admin-icon-preview','Pågår'],
  not_started:['draft','#admin-icon-unpublish','Inte startad'],
  finished:['draft','#admin-icon-unpublish','Avslutad'],
  missing:['draft','#admin-icon-unpublish','Ingen tävling']
};

export function initZoo(supabase, el) {
  const pane = el('ldv-pane-zoo');
  let request = 0;

  function badge(phase) {
    const [state, icon, text] = BADGE[phase] ?? BADGE.missing;
    const node = el('zoo-badge');
    node.dataset.state = state;
    node.querySelector('use').setAttribute('href', icon);
    node.querySelector('span').textContent = text;
  }
  function fact(list, term, value) {
    const dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = term; dd.textContent = value;
    list.append(dt, dd);
  }
  function cell(row, text) { row.insertCell().textContent = text; }
  function clear() {
    for (const id of ['zoo-facts','zoo-rounds','zoo-board','zoo-waiting','zoo-near']) el(id).replaceChildren();
    for (const id of ['zoo-board-empty','zoo-near-empty']) el(id).hidden = true;
    el('zoo-board-note').textContent = '';
  }

  function render(data) {
    const rounds = data.rounds ?? [], open = rounds.filter(r => r.isUnlocked);
    const current = open.at(-1), next = rounds.find(r => !r.isUnlocked);
    badge(data.phase);
    el('zoo-state').textContent = {
      missing:'Resan har ingen tävling.',
      not_started:'Tävlingen börjar '+when(data.opensAt)+'.',
      ongoing:'Omgång '+((current?.roundIndex ?? 0)+1)+' av '+rounds.length+' är öppen.'+(next?' Nästa omgång öppnar '+when(next.unlockAt)+'.':' Alla omgångar är öppna.'),
      finished:'Tävlingen stängde '+when(data.cutoffAt)+'. Deltagarna ser topplistan.'
    }[data.phase] ?? '';
    // Deltagarappen visar bara tävlingen för den aktuella resan 2027.
    if (data.phase !== 'missing' && data.playable === false) el('zoo-state').textContent += ' Tävlingen för den här resan visas inte i deltagarappen.';

    const facts = el('zoo-facts');
    if (data.phase !== 'missing') {
      fact(facts, 'Öppnar', when(data.opensAt));
      fact(facts, 'Stänger', when(data.cutoffAt));
      fact(facts, 'Porträtt', rounds.length+' omgångar, '+data.questions+' porträtt');
      fact(facts, 'Har spelat', data.leaderboard.length+' av '+data.confirmed+' bekräftade');
    }

    for (const round of rounds) {
      const item = document.createElement('li');
      const head = document.createElement('strong'), meta = document.createElement('span');
      head.textContent = 'Omgång '+(round.roundIndex+1)+' · '+day(round.unlockAt);
      meta.textContent = round.isUnlocked
        ? round.players+' har spelat · '+round.correct+' av '+round.answers+' svar rätt'
        : 'Öppnar '+when(round.unlockAt);
      item.dataset.state = round.isUnlocked ? 'open' : 'locked';
      item.append(head, meta);
      el('zoo-rounds').append(item);
    }

    // Samma ordning som deltagarnas topplista. Lika poäng ger samma placering.
    el('zoo-board-note').textContent = data.phase === 'finished'
      ? 'Samma topplista som deltagarna ser.'
      : 'Deltagarna ser topplistan först när tävlingen har stängt.';
    let place = 0, last = null;
    data.leaderboard.forEach((entry, index) => {
      if (entry.points !== last) { place = index+1; last = entry.points; }
      const row = el('zoo-board').insertRow();
      cell(row, String(place));
      const name = row.insertCell(), strong = document.createElement('strong'), full = document.createElement('small');
      strong.textContent = entry.name;
      full.textContent = entry.fullName;
      name.append(strong, full);
      cell(row, String(entry.points));
      cell(row, (entry.rounds ?? []).filter(r => open.some(o => o.roundIndex === r.roundIndex)).map(r => r.answered ? String(r.points) : '–').join(' · '));
    });
    el('zoo-board-empty').hidden = data.leaderboard.length > 0;
    el('zoo-board-table').hidden = !data.leaderboard.length;

    el('zoo-waiting-note').textContent = data.notStarted.length
      ? data.notStarted.length+' av '+data.confirmed+' bekräftade deltagare har inte svarat på något porträtt.'
      : 'Alla bekräftade deltagare har börjat.';
    for (const person of data.notStarted) {
      const item = document.createElement('li');
      item.textContent = person.fullName;
      el('zoo-waiting').append(item);
    }

    for (const miss of data.nearMisses) {
      const row = el('zoo-near').insertRow();
      cell(row, miss.guess);
      cell(row, miss.nickname ? miss.firstName+' ('+miss.nickname+')' : miss.firstName);
      cell(row, String(miss.times));
    }
    el('zoo-near-empty').hidden = data.nearMisses.length > 0;
    el('zoo-near-table').hidden = !data.nearMisses.length;
  }

  async function load() {
    const token = ++request, trip = Number(el('trip').value);
    clear();
    el('zoo-status').textContent = '';
    if (!trip) { badge('missing'); el('zoo-state').textContent = 'Välj en resa.'; return; }
    el('zoo-state').textContent = 'Läser tävlingen …';
    el('zoo-refresh').disabled = true;
    try {
      const {data, error} = await supabase.rpc('ldv_v3_admin_zoo_overview', {p_trip: trip});
      if (token !== request) return;
      if (error) throw error;
      render(data);
    } catch {
      if (token === request) { el('zoo-state').textContent = 'Tävlingen kunde inte läsas. Försök igen.'; }
    } finally {
      if (token === request) el('zoo-refresh').disabled = false;
    }
  }

  pane.addEventListener('zoo-open', load);
  el('zoo-refresh').addEventListener('click', load);
  el('trip').addEventListener('change', () => { if (!pane.hidden) load(); });
}
