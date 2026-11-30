const levels = {general:'Allmänt', change:'Ändring', important:'Viktigt', urgent:'Akut'};

export function initNotices(client, el) {
  const panel = el('notice-panel'), list = el('notice-list'), status = el('notice-status');
  const trip = el('trip');
  let generation = 0;
  const unsaved = value => panel.toggleAttribute('data-unsaved', value);
  list.addEventListener('input', () => unsaved(true));

  function clone(name) {
    return el('notice-'+name).content.firstElementChild.cloneNode(true);
  }

  async function load(message = '') {
    const token = ++generation, tripId = Number(trip.value);
    list.replaceChildren();
    unsaved(false);
    list.inert = false;
    status.textContent = tripId ? 'Läser meddelanden …' : 'Välj en arbetsresa.';
    if (!tripId) return;
    const current = () => token === generation && tripId === Number(trip.value);
    async function rpc(action, params = {}) {
      const {data,error} = await client.rpc('ldv_v3_itinerary', {p_trip:tripId,p_action:action,...params});
      if (error) throw error;
      return data;
    }
    let busy = false;
    async function write(action, record, content) {
      if (!current() || busy) return;
      busy = list.inert = true;
      status.textContent = 'Sparar …';
      try {
        await rpc(action, {p_program:{id:record.id,...content},p_revision:record.revision??null});
        if (current()) await load({notice_publish:'Publicerat.',notice_save:'Utkast sparat.',notice_unpublish:'Avpublicerat. Meddelandet finns kvar som utkast.',notice_delete:'Meddelandet togs bort.'}[action]);
      } catch (error) {
        if (!current()) return;
        busy = list.inert = false;
        status.textContent = error.message.includes('conflict') ? 'Meddelandet har ändrats. Kopiera eventuell ny text och hämta senaste version.' : 'Kunde inte bekräfta ändringen. '+error.message;
        if (!list.querySelector('[data-action="reload"]')) {
          const reload = clone('reload');
          reload.onclick = () => load();
          list.append(reload);
        }
      }
    }
    // Meddelandet visas med deltagarappens egna klasser (ldv-notice ldv-notice-<nivå>).
    function preview(content, draft) {
      const box = clone('preview');
      box.classList.add('ldv-notice-'+content.level);
      box.classList.toggle('notice-unpublished', draft);
      box.querySelector('[data-level]').textContent = levels[content.level];
      box.querySelector('[data-text]').textContent = content.text;
      return box;
    }
    function showVersion(node, content, draft, labelled) {
      node.hidden = false;
      node.querySelector('.notice-version-label').hidden = !labelled;
      node.append(preview(content, draft));
    }
    function editor(record, cancel) {
      const content = record.draft ?? record.published ?? {level:'general',text:''};
      const form = clone('editor');
      const area = form.querySelector('textarea'), box = form.querySelector('[data-box]');
      const count = form.querySelector('[data-count]');
      const radios = [...form.querySelectorAll('input[name="notice-level"]')];
      const selected = radios.find(radio => radio.value === content.level) ?? radios[0];
      const heading = form.querySelector('[data-title]');
      heading.textContent = record.published || record.draft ? 'Redigera meddelande' : 'Nytt meddelande';
      if (record.published) showVersion(form.querySelector('[data-published]'), record.published, false, true);
      count.id = 'notice-count-'+record.id;
      area.setAttribute('aria-describedby', count.id);
      selected.checked = true;
      area.value = content.text;
      function paint() {
        const level = radios.find(radio => radio.checked).value;
        for (const name of Object.keys(levels)) box.classList.toggle('ldv-notice-'+name, name === level);
        box.querySelector('[data-level]').textContent = levels[level];
        count.textContent = area.value.length+' av '+area.maxLength+' tecken';
      }
      form.addEventListener('input', paint);
      paint();
      function submit(action) {
        if (!area.value.trim()) {area.focus();return;}
        write(action,record,{level:radios.find(radio => radio.checked).value,text:area.value.trim()});
      }
      form.onsubmit = event => event.preventDefault();
      form.querySelector('[data-action="publish"]').onclick = () => submit('notice_publish');
      form.querySelector('[data-action="save"]').onclick = () => submit('notice_save');
      form.querySelector('[data-action="cancel"]').onclick = cancel;
      list.replaceChildren(form);
      unsaved(false);
      heading.focus();
    }
    try {
      const records = await rpc('notices');
      if (!current()) return;
      function render() {
        const add = clone('new');
        const cancel = () => {render();list.firstElementChild.focus();};
        add.onclick = () => editor({id:crypto.randomUUID()},cancel);
        list.replaceChildren(add);
        unsaved(false);
        if (!records.length) list.append(clone('empty'));
        for (const record of records) {
          const card = clone('card'), content = record.draft ?? record.published;
          const changed = Boolean(record.published && record.draft && (record.draft.level !== record.published.level || record.draft.text !== record.published.text));
          const state = changed ? 'changed' : record.published ? 'published' : 'draft';
          const badge = card.querySelector('[data-state]');
          badge.dataset.state = state;
          badge.querySelector('use').setAttribute('href', {published:'#admin-icon-preview',draft:'#admin-icon-edit',changed:'#admin-icon-alert'}[state]);
          badge.querySelector('span').textContent = {published:'Visas för deltagarna',draft:'Utkast, inte publicerat',changed:'Ändrat, inte publicerat'}[state];
          if (changed) showVersion(card.querySelector('[data-published]'), record.published, false, true);
          showVersion(card.querySelector('[data-draft]'), content, state !== 'published', changed);
          card.querySelector('[data-action="edit"]').onclick = () => editor(record,cancel);
          const publish = card.querySelector('[data-action="publish"]');
          publish.hidden = state === 'published';
          publish.onclick = () => write('notice_publish',record,content);
          const unpublish = card.querySelector('[data-action="unpublish"]');
          unpublish.hidden = !record.published;
          unpublish.onclick = () => write('notice_unpublish',record,{});
          card.querySelector('[data-action="delete"]').onclick = () => {
            if (confirm('Ta bort meddelandet ”'+content.text+'” från resan?')) write('notice_delete',record,{});
          };
          list.append(card);
        }
      }
      render();
      status.textContent = message;
    } catch (error) {
      if (!current()) return;
      status.textContent = 'Kunde inte läsa meddelandena. '+error.message;
      const retry = clone('retry');
      retry.onclick = () => load();
      list.append(retry);
    }
  }
  panel.addEventListener('open',()=>load());
  trip.addEventListener('change',()=>{if (panel.parentElement.dataset.mode==='notices') load();});
  if (panel.parentElement.dataset.mode==='notices') load();
}
