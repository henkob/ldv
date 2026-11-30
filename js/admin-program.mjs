function validate(days) {
  if (!Array.isArray(days)) throw Error('Veckoprogrammet måste vara en lista.');
  const dates = new Set();
  for (const day of days) {
    if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day.date) || typeof day.title !== 'string' || !day.title.trim())
      throw Error('Fyll i datum och rubrik för varje programdag.');
    if (dates.has(day.date)) throw Error('Datumet används redan av en programdag.');
    if (!Array.isArray(day.items) || !day.items.length || day.items.some(item =>
      !Array.isArray(item) || item.length !== 2 || item.some(value => typeof value !== 'string' || !value.trim())))
      throw Error('Ange tid och aktivitet för varje rad.');
    if ('notices' in day) throw Error('Redigera meddelanden under Viktiga meddelanden.');
    dates.add(day.date);
  }
}

const dateFormat = new Intl.DateTimeFormat('sv-SE', {weekday:'long', day:'numeric', month:'long', year:'numeric', timeZone:'UTC'});
const longDate = date => /^\d{4}-\d{2}-\d{2}$/.test(date) ? dateFormat.format(new Date(date+'T12:00:00Z')) : '';
const nextDate = date => new Date(Date.parse(date+'T12:00:00Z') + 864e5).toISOString().slice(0,10);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function initProgram(client, el) {
  const panel = el('program-panel'), body = el('program-body'), status = el('program-status'), trip = el('trip');
  const clone = name => el('program-'+name).content.firstElementChild.cloneNode(true);
  const action = (node,name,fn) => {node.querySelector('[data-action="'+name+'"]').onclick = fn;};
  let generation = 0;
  const unsaved = value => panel.toggleAttribute('data-unsaved', value);
  body.addEventListener('input', () => unsaved(true));
  async function load() {
    const token = ++generation, id = Number(trip.value);
    const current = () => token === generation && Number(trip.value) === id;
    body.replaceChildren();
    unsaved(false);
    body.inert = false;
    status.textContent = id ? 'Läser veckoprogrammet …' : 'Välj en arbetsresa.';
    if (!id) return;
    let days, revision, published = null, busy = false;
    async function rpc(name, values) {
      const {data,error} = await client.rpc('ldv_v3_itinerary',{p_trip:id,p_action:'program_'+name,...values});
      if (error) throw error;
      return data;
    }
    function showError(error) {
      status.textContent = error.message.includes('conflict') ? 'Programmet har ändrats. Kopiera dina ändringar och hämta senaste version.' : error.message;
      if (!body.querySelector('[data-action="reload"]')) {
        const retry = clone('retry');
        retry.onclick = load;
        body.append(retry);
      }
    }
    async function write(name,next) {
      if (!current() || busy) return false;
      try {
        validate(next);
        busy = body.inert = true;
        const result = await rpc(name,{p_revision:revision,...(name==='save'?{p_program:next}:{})});
        if (!current()) return false;
        revision = result.revision;
        days = next;
        if (name === 'publish') published = structuredClone(next);
        list();
        status.textContent = name==='save' ? 'Utkast sparat.' : 'Veckoprogrammet är publicerat.';
        return true;
      } catch(error) {
        if (current()) showError(error);
        return false;
      } finally {
        if (current()) busy = body.inert = false;
      }
    }
    // Publiceringsstatus jämförs med samma läsning som deltagarappen använder.
    function state() {
      if (published === null) return null;
      if (!published.length) return days.length ? 'draft' : null;
      return same(sorted(days), sorted(published)) ? 'published' : 'changed';
    }
    const sorted = list => [...list].sort((a,b)=>a.date.localeCompare(b.date));
    function edit(index, source = days[index]) {
      const isNew = index === days.length;
      const day = source ?? {date:'',title:'',items:[['','']]};
      const form = clone('edit'), rows = form.querySelector('[data-activities]');
      const date = form.querySelector('[name=date]'), title = form.querySelector('[name=title]');
      const heading = form.querySelector('[data-heading]');
      heading.textContent = isNew ? (source ? 'Kopia av '+source.title : 'Ny programdag') : 'Redigera '+(longDate(day.date) || day.title);
      date.value = isNew && source ? (days.some(d => d.date === nextDate(source.date)) ? '' : nextDate(source.date)) : day.date;
      title.value = day.title;
      function renumber() {
        [...rows.children].forEach((row, i) => {
          const n = i + 1, total = rows.children.length;
          const what = row.querySelector('[name=activity]').value.trim() || 'rad '+n;
          row.querySelector('[data-time-label]').textContent = 'Tid, rad '+n;
          row.querySelector('[data-activity-label]').textContent = 'Aktivitet, rad '+n;
          const label = (name, text) => row.querySelector('[data-action="'+name+'"]').setAttribute('aria-label', text+' '+what);
          label('up','Flytta upp'); label('down','Flytta ned'); label('insert','Infoga rad under'); label('remove','Ta bort');
          row.querySelector('[data-action="up"]').disabled = i === 0;
          row.querySelector('[data-action="down"]').disabled = i === total - 1;
          row.querySelector('[data-action="remove"]').disabled = total === 1;
        });
      }
      function changed() { unsaved(true); renumber(); }
      function makeRow(item) {
        const row = clone('activity');
        row.querySelector('[name=time]').value = item[0];
        row.querySelector('[name=activity]').value = item[1];
        row.querySelector('[name=activity]').addEventListener('input', renumber);
        action(row,'up',()=>{ if (row.previousElementSibling) { row.previousElementSibling.before(row); changed(); row.querySelector('[data-action="up"]').disabled ? row.querySelector('[data-action="down"]').focus() : row.querySelector('[data-action="up"]').focus(); } });
        action(row,'down',()=>{ if (row.nextElementSibling) { row.nextElementSibling.after(row); changed(); row.querySelector('[data-action="down"]').disabled ? row.querySelector('[data-action="up"]').focus() : row.querySelector('[data-action="down"]').focus(); } });
        action(row,'insert',()=>{ const next = makeRow(['','']); row.after(next); changed(); next.querySelector('[name=time]').focus(); });
        action(row,'remove',()=>{
          const focus = row.nextElementSibling ?? row.previousElementSibling;
          row.remove(); changed();
          focus?.querySelector('[name=time]').focus();
        });
        return row;
      }
      day.items.forEach(item => rows.append(makeRow(item)));
      renumber();
      action(form,'add-item',()=>{ const row = makeRow(['','']); rows.append(row); changed(); row.querySelector('[name=time]').focus(); });
      form.onsubmit = async event => {
        event.preventDefault();
        const items = [...rows.children].map(row=>[row.querySelector('[name=time]').value.trim(),row.querySelector('[name=activity]').value.trim()]);
        const next = days.slice();
        next[index] = {...(isNew ? {} : day),date:date.value,title:title.value.trim(),items};
        await write('save',next);
      };
      action(form,'cancel',list);
      body.replaceChildren(form);
      unsaved(isNew && Boolean(source));
      status.textContent = '';
      heading.focus();
    }
    function list() {
      const view = clone('list');
      const host = view.querySelector('[data-days]');
      for (const {day,index} of days.map((day,index)=>({day,index})).sort((a,b)=>a.day.date.localeCompare(b.day.date))) {
        const card = clone('day');
        card.querySelector('[data-title]').textContent = day.title;
        card.querySelector('[data-date]').textContent = longDate(day.date);
        for (const [time,activity] of day.items) {
          const item = clone('item');
          item.querySelector('[data-time]').textContent = time;
          item.querySelector('[data-activity]').textContent = activity;
          card.querySelector('ul').append(item);
        }
        for (const name of ['edit','copy','delete']) card.querySelector('[data-action="'+name+'"]').setAttribute('aria-label', card.querySelector('[data-action="'+name+'"]').textContent.trim()+' '+day.title);
        action(card,'edit',()=>edit(index));
        action(card,'copy',()=>edit(days.length, structuredClone(day)));
        action(card,'delete',()=>{
          if (confirm('Ta bort programdagen ”'+day.title+'” från utkastet?')) write('save',days.filter((_,i)=>i!==index));
        });
        host.append(card);
      }
      const now = state(), badge = view.querySelector('[data-state]');
      badge.hidden = !now;
      if (now) {
        badge.dataset.state = now;
        badge.querySelector('use').setAttribute('href', {published:'#admin-icon-preview',draft:'#admin-icon-edit',changed:'#admin-icon-alert'}[now]);
        badge.querySelector('span').textContent = {published:'Visas för deltagarna',draft:'Inte publicerat',changed:'Ändrat, inte publicerat'}[now];
      }
      view.querySelector('[data-summary]').textContent = days.length ? days.length+(days.length===1?' programdag':' programdagar')+' i utkastet för '+trip.selectedOptions[0].textContent+'.' : 'Inga programdagar i utkastet för '+trip.selectedOptions[0].textContent+'.';
      action(view,'add',()=>edit(days.length));
      const publish = view.querySelector('[data-action="publish"]');
      publish.hidden = now === 'published';
      publish.onclick = () => {
        if (confirm('Publicera '+(days.length?'veckoprogrammet':'ett tomt veckoprogram')+' för '+trip.selectedOptions[0].textContent+'?')) write('publish',days);
      };
      body.replaceChildren(view);
      unsaved(false);
    }
    try {
      const [data, read] = await Promise.all([rpc('draft'), client.rpc('ldv_v3_itinerary',{p_trip:id,p_action:'read'})]);
      if (!current()) return;
      days = data.program;
      revision = data.revision;
      published = read.error || !Array.isArray(read.data?.program) ? null : read.data.program;
      list();
      status.textContent = '';
    } catch(error) {
      if (current()) showError(error);
    }
  }
  panel.addEventListener('open',load);
  trip.addEventListener('change',()=>{if (panel.parentElement.dataset.mode==='program') load();});
  if (panel.parentElement.dataset.mode==='program') load();
}
