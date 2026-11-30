// Reseinformation: fyra kort som ersätter deltagarappens standardtext när de har egen text.
const SECTIONS = ['utresa','hemresa','bagage','arrangor'];
const same = (a, b) => JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));
export function normalize(travel) {
  const out = {};
  for (const key of SECTIONS) {
    const row = travel?.[key];
    const lines = Array.isArray(row?.lines) ? row.lines.filter(line => typeof line === 'string' && line.trim()) : [];
    if (lines.length) out[key] = {subtitle: String(row.subtitle ?? '').trim(), lines: lines.map(line => line.trim())};
  }
  return out;
}

// Läser appens standardtext från deltagarappens egen sida.
function textLines(root) {
  const lines = [];
  let current = '';
  const flush = () => { const text = current.replace(/\s+/g, ' ').trim(); if (text) lines.push(text); current = ''; };
  (function walk(node) {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) { current += child.textContent; continue; }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      if (child.tagName === 'BR') { flush(); continue; }
      if (child.tagName === 'A') { current += ' ' + child.textContent.replace(/↗/g, '').trim() + ': ' + child.getAttribute('href'); continue; }
      const block = /^(P|DIV|LI|UL|OL|H[1-6])$/.test(child.tagName);
      if (block) flush(); else current += ' ';
      walk(child);
      if (block) flush(); else current += ' ';
    }
  })(root);
  flush();
  return lines;
}
async function readDefaults() {
  try {
    const response = await fetch('./index.html', {cache: 'no-store'});
    if (!response.ok) throw Error(response.status);
    const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
    return Object.fromEntries(SECTIONS.map(key => {
      const card = doc.querySelector('[data-offline-travel="' + key + '"]');
      return [key, card ? {
        title: card.querySelector('summary span')?.textContent.trim() ?? key,
        subtitle: card.querySelector('summary small')?.textContent.trim() ?? '',
        lines: textLines(card.querySelector('.travel-content') ?? card),
        content: card.querySelector('.travel-content')
      } : {title: key, subtitle: '', lines: [], content: null}];
    }));
  } catch {
    return Object.fromEntries(SECTIONS.map(key => [key, {title: key, subtitle: '', lines: [], content: null}]));
  }
}
function paragraph(line) {
  const p = document.createElement('p');
  for (const part of line.split(/(https:\/\/[^\s]+)/)) {
    if (!part) continue;
    if (/^https:\/\//.test(part)) {
      const a = document.createElement('a');
      a.href = part; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = part;
      p.append(a);
    } else p.append(part);
  }
  return p;
}

export function initItinerary(supabase, el) {
  const editor = el('itinerary-editor'), host = el('itinerary-fields'), status = el('itinerary-status'), trip = el('trip');
  const save = el('itinerary-save'), publish = el('itinerary-publish'), reload = el('itinerary-load'), badge = el('itinerary-state');
  const defaults = readDefaults();
  let tripId = 0, revision = 0, travel = {}, published = null, saved = true, busy = false, request = 0;

  function state() {
    if (published === null) return null;
    const draft = normalize(travel), live = normalize(published);
    if (same(draft, live)) return Object.keys(live).length ? 'published' : null;
    return Object.keys(live).length ? 'changed' : 'draft';
  }
  function controls() {
    const now = state();
    save.disabled = busy || !tripId || saved;
    save.classList.toggle('secondary', saved);
    publish.hidden = !tripId || !saved || now === 'published' || now === null;
    publish.disabled = busy;
    reload.disabled = busy;
    editor.toggleAttribute('data-unsaved', Boolean(tripId) && !saved);
    badge.hidden = !tripId || (now === null && saved);
    const shown = !saved ? 'unsaved' : now;
    if (!badge.hidden) {
      badge.dataset.state = shown === 'unsaved' ? 'changed' : shown;
      badge.querySelector('use').setAttribute('href', {published:'#admin-icon-preview', draft:'#admin-icon-edit', changed:'#admin-icon-alert', unsaved:'#admin-icon-alert'}[shown]);
      badge.querySelector('span').textContent = {published:'Visas för deltagarna', draft:'Inte publicerat', changed:'Ändrat, inte publicerat', unsaved:'Osparade ändringar'}[shown];
    }
  }
  function reset() {
    request++;
    tripId = 0; travel = {}; published = null; saved = true; busy = false;
    host.replaceChildren();
    reload.hidden = true;
    status.textContent = '';
    controls();
  }
  async function render() {
    const texts = await defaults;
    host.replaceChildren();
    for (const key of SECTIONS) {
      const base = texts[key], box = el('travel-section-template').content.firstElementChild.cloneNode(true);
      const own = travel[key];
      box.dataset.itinerarySection = key;
      box.querySelector('[data-title]').textContent = base.title;
      const source = box.querySelector('[data-source]');
      source.textContent = own ? 'Egen text' : 'Appens standardtext';
      source.dataset.source = own ? 'own' : 'default';
      const fields = box.querySelector('[data-fields]'), subtitle = box.querySelector('[data-subtitle]'), lines = box.querySelector('[data-lines]');
      fields.hidden = !own;
      box.querySelector('[data-add]').hidden = Boolean(own);
      box.querySelector('[data-reset]').hidden = !own;
      const preview = () => {
        const row = own ? {subtitle: subtitle.value.trim(), lines: lines.value.split('\n').filter(line => line.trim())} : null;
        box.querySelector('[data-preview-title]').textContent = base.title;
        box.querySelector('[data-preview-subtitle]').textContent = row?.subtitle || base.subtitle;
        // Standardtexten visas som deltagarappens eget kort, med dess egen markup.
        const content = box.querySelector('[data-preview-content]');
        if (row) content.replaceChildren(...row.lines.map(paragraph));
        else if (base.content) content.replaceChildren(...document.importNode(base.content, true).childNodes);
        else content.replaceChildren(...base.lines.map(paragraph));
      };
      if (own) {
        subtitle.value = own.subtitle ?? '';
        lines.value = (own.lines ?? []).join('\n');
        const changed = () => { own.subtitle = subtitle.value; own.lines = lines.value.split('\n'); saved = false; preview(); controls(); };
        subtitle.addEventListener('input', changed);
        lines.addEventListener('input', changed);
      }
      box.querySelector('[data-add]').onclick = async () => {
        travel[key] = {subtitle: base.subtitle, lines: [...base.lines]};
        saved = false;
        await render();
        controls();
        host.querySelector('[data-itinerary-section="' + key + '"] [data-lines]')?.focus();
      };
      box.querySelector('[data-reset]').onclick = async () => {
        if (!confirm('Ta bort den egna texten för ' + base.title + ' och använda appens standardtext?')) return;
        delete travel[key];
        saved = false;
        await render();
        controls();
        host.querySelector('[data-itinerary-section="' + key + '"] [data-add]')?.focus();
      };
      preview();
      host.append(box);
    }
  }
  function fail(error) {
    status.textContent = 'Åtgärden kunde inte verifieras: ' + error.message + '. Hämta senaste version vid konflikt.';
    reload.hidden = false;
  }
  async function load() {
    const id = Number(trip.value), token = ++request;
    if (!id || busy) return;
    busy = true; controls();
    status.textContent = 'Läser reseinformation …';
    try {
      const [draft, read] = await Promise.all([
        supabase.rpc('ldv_v3_itinerary', {p_trip:id, p_action:'travel_draft'}),
        supabase.rpc('ldv_v3_itinerary', {p_trip:id, p_action:'read'})
      ]);
      if (token !== request || id !== Number(trip.value)) return;
      if (draft.error) throw draft.error;
      tripId = id;
      revision = Number(draft.data.revision);
      travel = normalize(draft.data.travel ?? {});
      published = read.error ? null : (read.data?.travel ?? {});
      saved = true;
      reload.hidden = true;
      await render();
      status.textContent = '';
    } catch (error) {
      if (token === request) fail(error);
    } finally {
      if (token === request) { busy = false; controls(); }
    }
  }
  async function write(action) {
    if (busy || !tripId || tripId !== Number(trip.value)) return;
    const params = {p_trip: tripId, p_action: 'travel_' + action, p_revision: revision};
    if (action === 'save') params.p_travel = normalize(travel);
    if (action === 'publish' && !confirm('Publicera reseinformationen för ' + trip.selectedOptions[0].textContent + '? Deltagarna ser den direkt.')) return;
    busy = true; controls();
    try {
      const {data, error} = await supabase.rpc('ldv_v3_itinerary', params);
      if (error) throw error;
      if (tripId !== Number(trip.value)) return;
      revision = Number(data.revision);
      if (action === 'save') { travel = normalize(travel); saved = true; status.textContent = 'Utkast sparat.'; }
      else { published = structuredClone(normalize(travel)); status.textContent = 'Reseinformationen är publicerad.'; }
      reload.hidden = true;
    } catch (error) {
      fail(error);
    } finally {
      busy = false; controls();
    }
  }
  reload.onclick = load;
  save.onclick = () => write('save');
  publish.onclick = () => write('publish');
  trip.addEventListener('change', () => { reset(); if (editor.closest('#ldv-pane-settings')?.dataset.mode === 'travel') load(); });
  reset();
}
