// Pillo front end. A home page plus four tabs (Scan, Review, Visit, Results).
// State lives in memory and is saved in the browser (localStorage) so a refresh doesn't lose your work.

const PATIENT = { name: 'Margaret Ellis', age: 74 };
const SAMPLE_FILES = ['1-lisinopril', '2-metformin', '3-ibuprofen', '4-acetaminophen-pm', '5-acetaminophen-es'];
const STORAGE_KEY = 'pillo-v1';

const state = {
  meds: [], // { id, drugName, ingredients:[{name,mg}], unitsPerDose, timesPerDay, asNeeded, directions, prescriber, unsureFields, confirmed, source, imageUrl }
  changes: [], // proposed visit changes, each with a status: pending | accepted | rejected | unverified
  flags: null, // last check result, used for the Results tab badge
  checkedKey: null, // the list as it was at the last check, to spot when results are out of date
  samplesLoaded: false,
};

const $ = (id) => document.getElementById(id);

// Build DOM nodes without innerHTML so transcript or label text can't inject HTML.
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k === 'class') node.className = v;
    else if (v === true) node.setAttribute(k, '');
    else if (v !== false && v != null) node.setAttribute(k, v);
  }
  for (const c of children.flat()) if (c != null) node.append(c);
  return node;
}

async function api(path, options = {}) {
  const res = await fetch(path, options);
  const body = await res.json();
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
  return body;
}

const postJson = (path, data) =>
  api(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });

const activeMeds = () => state.meds.filter((m) => !m.stopped);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Disable a button and show what's happening while a request runs, so it can't be clicked twice.
async function whileBusy(button, busyText, task) {
  const label = button.textContent;
  button.disabled = true;
  button.textContent = busyText;
  try {
    await task();
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
}

// ---------- Saving progress in the browser ----------

function save() {
  const data = {
    // Uploaded photos only live in this tab, so only the built-in sample images are kept.
    meds: state.meds.map((m) => ({ ...m, imageUrl: m.imageUrl?.startsWith('samples/') ? m.imageUrl : undefined })),
    changes: state.changes,
    transcript: $('transcript').value,
    samplesLoaded: state.samplesLoaded,
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function load() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!data) return;
    state.meds = data.meds ?? [];
    state.changes = data.changes ?? [];
    state.samplesLoaded = Boolean(data.samplesLoaded);
    $('transcript').value = data.transcript ?? '';
  } catch {
    localStorage.removeItem(STORAGE_KEY);
  }
}

$('start-over').addEventListener('click', () => {
  if (!confirm('Start over? This clears the medicine list, visit notes and results.')) return;
  localStorage.removeItem(STORAGE_KEY);
  location.hash = '#home';
  location.reload();
});

// Larger text for older eyes. The choice is remembered.
function setLargeText(on) {
  document.documentElement.classList.toggle('large-text', on);
  $('text-size').setAttribute('aria-pressed', String(on));
  localStorage.setItem('pillo-large-text', on ? '1' : '');
}
$('text-size').addEventListener('click', () => setLargeText(!document.documentElement.classList.contains('large-text')));

// Dark mode. index.html sets the starting theme before the page draws; this button switches it.
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const dark = theme === 'dark';
  $('theme').setAttribute('aria-pressed', String(dark));
  $('theme').title = dark ? 'Switch to light mode' : 'Switch to dark mode';
}
$('theme').addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem('pillo-theme', next);
  setTheme(next);
});

// ---------- Navigation: the URL hash picks the tab (#home, #scan, #review, #visit, #results) ----------

const VIEWS = ['home', 'scan', 'review', 'visit', 'results'];

function showView({ focus = true } = {}) {
  const name = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'home';
  document.body.dataset.view = name;
  for (const view of document.querySelectorAll('.view')) view.hidden = view.dataset.view !== name;
  for (const tab of document.querySelectorAll('[data-tab]')) {
    if (tab.dataset.tab === name) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  if (name === 'results') renderReady();
  window.scrollTo({ top: 0 });
  // Move keyboard and screen reader focus to the new page's heading.
  if (focus) document.querySelector(`.view[data-view="${name}"] h1`)?.focus({ preventScroll: true });
}

window.addEventListener('hashchange', () => showView());

// Small counters on the tabs, so you can see progress from anywhere.
function setBadge(id, text, kind = '') {
  const badge = $(id);
  badge.hidden = !text;
  badge.textContent = text;
  badge.className = `badge ${kind}`;
}

function updateBadges() {
  const meds = activeMeds();
  const checked = meds.filter((m) => m.confirmed).length;
  const pending = state.changes.filter((c) => c.status === 'pending').length;
  const reds = state.flags?.filter((f) => f.level === 'red').length ?? 0;
  const fresh = state.flags && !resultsOutOfDate();
  setBadge('badge-scan', meds.length ? String(meds.length) : '');
  setBadge('badge-review', meds.length ? `${checked}/${meds.length}` : '', meds.length && checked === meds.length ? 'done' : '');
  setBadge('badge-visit', pending ? String(pending) : '');
  setBadge('badge-results', fresh ? String(reds || '✓') : '', reds ? 'alert' : 'done');
}

// The home page buttons say "continue" once there's a saved list.
function updateHomeButtons() {
  const meds = activeMeds();
  const next = !meds.length ? null : meds.every((m) => m.confirmed) ? '#results' : '#review';
  for (const link of document.querySelectorAll('[data-demo="samples"]')) {
    link.textContent = next ? 'Continue where you left off' : "Try it with Margaret's bottles";
    link.setAttribute('href', next ?? '#scan');
  }
}

// ---------- 1. Scan ----------

function addTile(imageUrl, name) {
  const caption = el('figcaption', {}, 'Reading…');
  const tile = el('figure', { class: 'tile reading' }, el('img', { src: imageUrl, alt: `Label photo: ${name}` }), caption);
  $('thumbs').append(tile);
  return { tile, caption };
}

async function scanFiles(files) {
  $('scan-status').textContent = `Reading ${plural(files.length, 'label')}…`;
  for (const file of files) {
    // Sample bottles keep their real path so the photo still shows after a refresh.
    const imageUrl = file.sampleUrl ?? URL.createObjectURL(file);
    const { tile, caption } = addTile(imageUrl, file.name);

    const form = new FormData();
    form.append('image', file);
    try {
      const label = await api('/api/scan-label', { method: 'POST', body: form });
      if (label.error) {
        state.meds.push(blankMed({ drugName: file.name, unsureFields: ['drugName', 'ingredients'], readError: label.error, imageUrl }));
        tile.className = 'tile failed';
        caption.textContent = "Couldn't read this label";
      } else {
        state.meds.push({ ...blankMed(), ...label, source: 'label', imageUrl });
        tile.className = 'tile done';
        caption.textContent = label.drugName || 'Read';
      }
    } catch (err) {
      state.meds.push(blankMed({ drugName: file.name, readError: err.message, imageUrl }));
      tile.className = 'tile failed';
      caption.textContent = err.message;
    }
    renderMeds();
  }
  $('scan-status').textContent = 'Done. Next, check each one against its bottle.';
}

function blankMed(extra = {}) {
  return {
    id: crypto.randomUUID(),
    drugName: '',
    ingredients: [],
    unitsPerDose: 1,
    timesPerDay: 1,
    asNeeded: false,
    directions: '',
    prescriber: '',
    unsureFields: [],
    confirmed: false,
    source: 'manual',
    ...extra,
  };
}

$('label-files').addEventListener('change', (e) => scanFiles([...e.target.files]));

// Drag and drop onto the drop zone.
const dropzone = $('dropzone');
dropzone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropzone.classList.add('over');
});
dropzone.addEventListener('dragleave', () => dropzone.classList.remove('over'));
dropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropzone.classList.remove('over');
  const images = [...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'));
  if (images.length) scanFiles(images);
});

// Margaret's sample bottles load once, so a second click doesn't add duplicates.
async function useSamples() {
  if (state.samplesLoaded) return;
  state.samplesLoaded = true;
  $('use-samples').disabled = true;
  const files = await Promise.all(
    SAMPLE_FILES.map(async (name) => {
      const url = `samples/${name}.svg`;
      const blob = await (await fetch(url)).blob();
      return Object.assign(new File([blob], `${name}.svg`, { type: 'image/svg+xml' }), { sampleUrl: url });
    }),
  );
  scanFiles(files);
}

$('use-samples').addEventListener('click', useSamples);
// The "Try it with Margaret's bottles" buttons on the home page open Scan and load the samples.
for (const link of document.querySelectorAll('[data-demo="samples"]')) link.addEventListener('click', useSamples);

// ---------- 2. Review (confirm) ----------

// Shown as "acetaminophen 500 mg, diphenhydramine 25 mg". textToIngredients reads it back, with or without "mg".
const ingredientsToText = (ings) => ings.map((i) => (i.mg != null ? `${i.name} ${i.mg} mg` : i.name)).join(', ');

function textToIngredients(text) {
  return text
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const m = part.match(/^(.*?)\s*(\d+(?:\.\d+)?)?\s*(mg)?$/i);
      return { name: m[1].trim(), mg: m[2] ? Number(m[2]) : null };
    });
}

// "2 tablets, twice a day" or "2 tablets, up to 3 times a day when needed"
function howToTake(med) {
  const n = med.timesPerDay;
  const tablets = plural(med.unitsPerDose, 'tablet');
  if (med.asNeeded) return `${tablets}, up to ${plural(n, 'time')} a day when needed`;
  return `${tablets}, ${{ 1: 'once a day', 2: 'twice a day' }[n] ?? `${n} times a day`}`;
}

// A medicine can only be marked as checked once nothing on it is in doubt.
function blockedReason(med) {
  if (!med.drugName.trim()) return 'Add the medicine name first.';
  if (med.unsureFields?.length) return 'Check the highlighted field first.';
  return null;
}

// One labelled box on a medicine card. `size` sets its width on the card grid: half, third or full.
// If the AI was unsure about this field, the patient must edit it or tap "This matches the bottle".
function field(med, key, label, input, size = 'third') {
  const unsure = med.unsureFields?.includes(key);
  return el(
    'label',
    { class: `field ${size} ${unsure ? 'unsure' : ''}` },
    el('span', {}, label),
    input,
    unsure
      ? el(
          'span',
          { class: 'unsure-row' },
          el('small', {}, 'Pillo wasn’t sure. Check this on the bottle.'),
          el(
            'button',
            {
              type: 'button',
              class: 'matches-btn',
              onclick: (e) => {
                e.preventDefault();
                med.unsureFields = med.unsureFields.filter((k) => k !== key);
                renderMeds();
              },
            },
            'This matches the bottle',
          ),
        )
      : null,
  );
}

function medHeader(med) {
  const from =
    med.source === 'visit'
      ? 'Added from your visit recording'
      : /counter/i.test(med.prescriber)
        ? 'Bought over the counter'
        : med.prescriber
          ? `Prescribed by ${med.prescriber}`
          : 'Added by hand';
  return el(
    'header',
    { class: 'med-head' },
    med.imageUrl
      ? el('a', { class: 'label-photo', href: med.imageUrl, target: '_blank', title: 'Open the label photo full size' }, el('img', { src: med.imageUrl, alt: `Label photo for ${med.drugName || 'this medicine'}` }))
      : null,
    el('div', { class: 'title' }, el('h3', {}, med.drugName || 'New medicine'), el('p', {}, from)),
    med.confirmed ? el('span', { class: 'chip green' }, '✓ Checked') : el('span', { class: 'chip yellow' }, 'Needs checking'),
  );
}

// A checked medicine folds up into a short summary. "Edit" opens it again and un-checks it.
function checkedCard(med) {
  return el(
    'article',
    { class: 'med-card confirmed folded', 'data-id': med.id },
    medHeader(med),
    el(
      'div',
      { class: 'med-summary' },
      el('p', {}, el('b', {}, ingredientsToText(med.ingredients) || 'No ingredients'), el('span', {}, howToTake(med))),
      el(
        'button',
        {
          class: 'btn secondary small',
          onclick: () => {
            med.confirmed = false;
            renderMeds();
          },
        },
        'Edit',
      ),
    ),
  );
}

function medCard(med) {
  if (med.confirmed) return checkedCard(med);

  // Changing a field un-checks the card, and counts as checking that field.
  const update = (key, value) => {
    med[key] = value;
    med.confirmed = false;
    med.unsureFields = (med.unsureFields ?? []).filter((k) => k !== key);
    renderMeds();
  };
  const input = (key, type = 'text') =>
    el('input', {
      type,
      min: type === 'number' ? 0 : null,
      value: med[key] ?? '',
      onchange: (e) => update(key, type === 'number' ? Number(e.target.value) : e.target.value),
    });
  // Directions can be long, so they get a text box that grows to fit (no sideways scrolling).
  const directions = el('textarea', { rows: 2, onchange: (e) => update('directions', e.target.value) });
  directions.value = med.directions ?? '';

  const blocked = blockedReason(med);

  return el(
    'article',
    { class: 'med-card', 'data-id': med.id },
    medHeader(med),
    med.readError ? el('p', { class: 'note error' }, med.readError) : null,
    el(
      'div',
      { class: 'fields' },
      field(med, 'drugName', 'Medicine', input('drugName'), 'half'),
      field(
        med,
        'ingredients',
        'Active ingredients',
        el('input', {
          value: ingredientsToText(med.ingredients),
          placeholder: 'e.g. acetaminophen 500 mg',
          onchange: (e) => update('ingredients', textToIngredients(e.target.value)),
        }),
        'half',
      ),
      field(med, 'unitsPerDose', 'Tablets each time', input('unitsPerDose', 'number')),
      field(med, 'timesPerDay', med.asNeeded ? 'Most times a day' : 'Times a day', input('timesPerDay', 'number')),
      field(med, 'prescriber', 'Prescriber', input('prescriber')),
      field(med, 'directions', 'Directions', directions, 'full'),
    ),
    el(
      'footer',
      { class: 'med-foot' },
      el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: med.asNeeded, onchange: (e) => update('asNeeded', e.target.checked) }), 'Only take when needed'),
      el(
        'button',
        {
          class: 'text-btn',
          onclick: () => {
            state.meds = state.meds.filter((m) => m !== med);
            renderMeds();
          },
        },
        'Remove',
      ),
      blocked ? el('span', { class: 'blocked' }, blocked) : null,
      el(
        'button',
        {
          class: 'btn confirm-btn',
          disabled: Boolean(blocked),
          onclick: () => {
            med.confirmed = true;
            renderMeds();
            focusNextUnchecked();
          },
        },
        'I checked this against the bottle',
      ),
    ),
  );
}

// After checking one medicine, bring the next unchecked one into view.
function focusNextUnchecked() {
  const next = activeMeds().find((m) => !m.confirmed);
  const card = next && document.querySelector(`.med-card[data-id="${next.id}"]`);
  if (card) {
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    card.querySelector('input')?.focus({ preventScroll: true });
  } else {
    $('review-progress').scrollIntoView({ behavior: 'smooth', block: 'center' });
    $('review-next').focus({ preventScroll: true });
  }
}

// Redraws everything that depends on the medicine list: Review cards, side list, progress, tab badges, then saves.
function renderMeds() {
  const active = activeMeds();
  const checked = active.filter((m) => m.confirmed).length;
  const allChecked = active.length > 0 && checked === active.length;

  $('meds').replaceChildren(...active.map(medCard));
  if (!active.length) {
    $('meds').append(
      el('div', { class: 'empty-state' }, el('p', {}, 'No medicines yet. Scan your bottles first, or add one by hand.'), el('a', { class: 'btn secondary', href: '#scan' }, 'Go to Scan')),
    );
  }

  $('review-progress').hidden = !active.length;
  $('review-progress').classList.toggle('done', allChecked);
  $('review-bar').style.width = active.length ? `${(checked / active.length) * 100}%` : '0';
  $('review-count').textContent = allChecked ? `All ${active.length} checked` : `${checked} of ${active.length} checked`;
  $('review-next').hidden = !allChecked;

  renderList(active);
  updateBadges();
  updateHomeButtons();
  save();
}

// The compact list beside steps 1 to 3.
function renderList(active) {
  if (!active.length) {
    $('med-list').replaceChildren(el('p', { class: 'empty' }, 'Medicines you scan or add will appear here.'));
    return;
  }
  $('med-list').replaceChildren(
    el(
      'ul',
      {},
      ...active.map((m) =>
        el(
          'li',
          {},
          el('span', { class: `pill-dot ${m.confirmed ? 'ok' : ''}`, 'aria-hidden': 'true' }),
          el('span', { class: 'name' }, el('b', {}, m.drugName || 'New medicine'), el('small', {}, m.confirmed ? 'Checked' : 'Needs checking')),
        ),
      ),
    ),
  );
}

$('add-med').addEventListener('click', () => {
  state.meds.push(blankMed());
  renderMeds();
  document.querySelector('.med-card:last-child input')?.focus();
});

// ---------- 3. Record visit ----------

let recorder = null;

function setRecording(on) {
  $('record').classList.toggle('recording', on);
  $('record-label').textContent = on ? 'Stop' : 'Record';
}

$('record').addEventListener('click', async () => {
  if (recorder?.state === 'recording') {
    recorder.stop();
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = [];
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      setRecording(false);
      transcribe(new Blob(chunks, { type: recorder.mimeType }));
    };
    recorder.start();
    setRecording(true);
    $('visit-status').textContent = 'Recording… press stop when the visit is done.';
  } catch {
    $('visit-status').textContent = "Couldn't use the microphone. Try uploading audio or typing the notes.";
  }
});

$('audio-file').addEventListener('change', (e) => e.target.files[0] && transcribe(e.target.files[0]));

async function transcribe(blob) {
  $('visit-status').textContent = 'Transcribing…';
  const form = new FormData();
  form.append('audio', blob, blob.name || 'visit.webm');
  try {
    const { transcript } = await api('/api/transcribe', { method: 'POST', body: form });
    $('transcript').value = transcript;
    save();
    $('visit-status').textContent =
      MODE === 'mock' ? 'Mock mode: every recording transcribes to the sample visit.' : 'Transcribed. Read it and fix any mistakes.';
  } catch (err) {
    $('visit-status').textContent = err.message;
  }
}

$('transcript').addEventListener('input', save);

$('use-sample-visit').addEventListener('click', (e) =>
  whileBusy(e.currentTarget, 'Loading…', async () => {
    const { transcript } = await api('/api/sample-visit');
    $('transcript').value = transcript;
    save();
    $('visit-status').textContent = 'Loaded the sample cardiology visit.';
  }),
);

$('find-changes').addEventListener('click', (e) =>
  whileBusy(e.currentTarget, 'Finding changes…', async () => {
    try {
      const { changes } = await postJson('/api/visit-changes', { transcript: $('transcript').value, meds: state.meds });
      state.changes = changes.map((c) => ({ ...c, id: crypto.randomUUID(), status: c.verified ? 'pending' : 'unverified' }));
      renderChanges();
    } catch (err) {
      $('visit-status').textContent = err.message;
    }
  }),
);

const findMed = (drugName) => {
  const name = drugName.toLowerCase();
  return state.meds.find(
    (m) => !m.stopped && (m.drugName.toLowerCase().includes(name) || m.ingredients.some((i) => i.name.toLowerCase() === name)),
  );
};

function describeChange(c) {
  const dose = c.mg ? ` ${c.mg} mg` : '';
  if (c.action === 'add') return `Start ${c.drugName}${dose}`;
  if (c.action === 'stop') return `Stop ${c.drugName}`;
  return `Change ${c.drugName} to${dose || ' a new dose'}`;
}

// Before accepting, show what's on the list now, so the patient sees exactly what will change.
function changePreview(c) {
  if (c.status !== 'pending') return null;
  if (c.action === 'add') return el('p', { class: 'preview' }, 'This medicine is new to your list.');
  const existing = findMed(c.drugName);
  if (!existing) return el('p', { class: 'preview warn' }, `${c.drugName} isn't on your list, so there's nothing to change.`);
  const now = `${existing.drugName}, ${ingredientsToText(existing.ingredients)}`;
  if (c.action === 'stop') return el('p', { class: 'preview' }, `On your list now: ${now}. It will be removed.`);
  return el('p', { class: 'preview' }, 'On your list now: ', el('s', {}, now));
}

function applyChange(c) {
  const existing = findMed(c.drugName);
  if (c.action === 'add') {
    state.meds.push(
      blankMed({
        drugName: c.drugName,
        ingredients: [{ name: c.drugName.toLowerCase(), mg: c.mg }],
        timesPerDay: c.timesPerDay || 1,
        directions: c.directions,
        prescriber: 'From visit recording',
        source: 'visit',
        confirmed: true, // the patient just accepted it
      }),
    );
  } else if (!existing) {
    return `${c.drugName} isn't on your list, so nothing was changed.`;
  } else if (c.action === 'stop') {
    existing.stopped = true;
  } else {
    const ing = existing.ingredients.find((i) => i.name.toLowerCase() === c.drugName.toLowerCase()) ?? existing.ingredients[0];
    if (ing && c.mg) ing.mg = c.mg;
    if (c.timesPerDay) existing.timesPerDay = c.timesPerDay;
    existing.directions = c.directions;
    existing.unsureFields = [];
  }
  renderMeds();
  return null;
}

const ACTION_LABEL = { add: 'Start', stop: 'Stop', change: 'Change' };

function changeCard(c) {
  const kind = c.action === 'add' || c.action === 'stop' ? c.action : 'change';
  const outcome = { accepted: '✓ Updated your list', rejected: 'Not applied' }[c.status];
  return el(
    'article',
    { class: `change-card ${c.status}` },
    el('div', { class: 'change-top' }, el('span', { class: `action-chip ${kind}` }, ACTION_LABEL[kind]), el('h3', {}, describeChange(c))),
    el('figure', { class: 'quote' }, el('blockquote', {}, `“${c.quote}”`), el('figcaption', {}, 'Your doctor’s words, from the transcript')),
    changePreview(c),
    c.status === 'unverified' ? el('p', { class: 'error' }, "Pillo couldn't find these words in the transcript, so this change was not used.") : null,
    c.note ? el('p', { class: 'error' }, c.note) : null,
    c.status === 'pending'
      ? el(
          'div',
          { class: 'row' },
          el(
            'button',
            {
              class: 'btn primary small',
              onclick: () => {
                c.note = applyChange(c);
                c.status = c.note ? 'rejected' : 'accepted';
                renderChanges();
              },
            },
            'Accept change',
          ),
          el(
            'button',
            {
              class: 'btn secondary small',
              onclick: () => {
                c.status = 'rejected';
                renderChanges();
              },
            },
            'Reject',
          ),
        )
      : outcome
        ? el('p', { class: 'outcome' }, outcome)
        : null,
  );
}

function renderChanges() {
  if (!state.changes.length) {
    $('changes').replaceChildren(el('p', { class: 'empty' }, 'No medicine changes found. If your doctor changed something, add it by hand in Review.'));
  } else {
    $('changes').replaceChildren(...state.changes.map(changeCard));
  }
  updateBadges();
  save();
}

// ---------- 4. Check (results) ----------

// A fingerprint of the confirmed list, to tell when results no longer match it.
const listKey = () =>
  JSON.stringify(activeMeds().map((m) => [m.drugName, m.ingredients, m.unitsPerDose, m.timesPerDay, m.asNeeded, m.confirmed]));
const resultsOutOfDate = () => state.flags !== null && state.checkedKey !== listKey();

// The line above the Check button says what will be checked, and warns if results are out of date.
function renderReady() {
  const active = activeMeds();
  const checked = active.filter((m) => m.confirmed).length;
  $('ready-text').textContent = !active.length
    ? 'No medicines yet. Start by scanning your bottles.'
    : checked === active.length
      ? `${plural(active.length, 'medicine')} confirmed and ready to check.`
      : `${checked} of ${active.length} medicines confirmed. Pillo only checks what you've confirmed.`;
  $('stale').hidden = !resultsOutOfDate();
  $('check').textContent = state.flags ? 'Check again' : 'Check my medicines';
}

$('check').addEventListener('click', (e) => {
  const active = activeMeds();
  const unconfirmed = active.filter((m) => !m.confirmed);
  if (!active.length) {
    $('results').replaceChildren(el('p', { class: 'error' }, 'Add your medicines first.'));
    return;
  }
  if (unconfirmed.length) {
    $('results').replaceChildren(
      el(
        'p',
        { class: 'error' },
        `Please confirm ${unconfirmed.map((m) => m.drugName || 'unnamed medicine').join(', ')} in Review first. Pillo only checks what you've confirmed. `,
        el('a', { href: '#review' }, 'Go to Review'),
      ),
    );
    return;
  }
  return whileBusy(e.currentTarget, 'Checking…', async () => {
    try {
      const { flags, plan } = await postJson('/api/check', { meds: active, patient: PATIENT });
      state.flags = flags;
      state.checkedKey = listKey();
      renderResults(flags, plan, active);
      updateBadges();
    } catch (err) {
      $('results').replaceChildren(el('p', { class: 'error' }, err.message));
    }
  }).then(renderReady);
});

function renderResults(flags, plan, meds) {
  const reds = flags.filter((f) => f.level === 'red');
  const nameOf = (id) => meds.find((m) => m.id === id)?.drugName;
  // Urgent flags first.
  const sorted = [...reds, ...flags.filter((f) => f.level !== 'red')];

  const verdict = reds.length
    ? el(
        'div',
        { class: 'verdict urgent', role: 'alert' },
        el('span', { class: 'verdict-icon', 'aria-hidden': 'true' }, '!'),
        el(
          'div',
          {},
          el('h2', {}, `${plural(reds.length, 'urgent issue')}. Call your pharmacist or doctor today, before your next dose.`),
          el('p', {}, "Don't stop a prescribed medicine on your own. If you think you've taken too much acetaminophen, call Poison Control at 1-800-222-1222. In an emergency, call 911."),
        ),
      )
    : el(
        'div',
        { class: 'verdict ok' },
        el('span', { class: 'verdict-icon', 'aria-hidden': 'true' }, '✓'),
        el(
          'div',
          {},
          el('h2', {}, 'No problems found by Pillo’s rules.'),
          el('p', {}, 'Pillo only knows a few medicines, so still review your list with your pharmacist.'),
        ),
      );

  const flagCards = sorted.map((f) =>
    el(
      'article',
      { class: `flag ${f.level}` },
      el('div', { class: 'flag-top' }, el('span', { class: `chip ${f.level}` }, f.level === 'red' ? 'Urgent' : 'Check'), el('strong', {}, f.title)),
      el('p', {}, f.detail),
      el('div', { class: 'involves' }, ...[...new Set(f.medIds.map(nameOf))].filter(Boolean).map((n) => el('span', { class: 'chip grey' }, n))),
    ),
  );

  // The full list goes on the printout too, so the pharmacist sees exactly what was checked.
  const medTable = el(
    'section',
    { class: 'side-card med-table' },
    el('h2', {}, `${PATIENT.name}'s medicines`),
    el(
      'div',
      { class: 'table-wrap' },
      el(
        'table',
        {},
        el('thead', {}, el('tr', {}, el('th', {}, 'Medicine'), el('th', {}, 'Contains'), el('th', {}, 'How to take'), el('th', {}, 'From'))),
        el(
          'tbody',
          {},
          ...meds.map((m) =>
            el('tr', {}, el('td', {}, m.drugName), el('td', {}, ingredientsToText(m.ingredients)), el('td', {}, howToTake(m)), el('td', {}, m.prescriber || 'Not given')),
          ),
        ),
      ),
    ),
  );

  $('results').replaceChildren(
    verdict,
    el(
      'div',
      { class: 'results-grid' },
      el('section', {}, el('h2', {}, 'What Pillo found'), ...(flagCards.length ? flagCards : [el('p', { class: 'empty' }, 'Nothing flagged.')])),
      el(
        'div',
        {},
        el(
          'section',
          { class: 'side-card' },
          el('h2', {}, 'Questions for your pharmacist'),
          flags.length ? el('ol', {}, ...sorted.map((f) => el('li', {}, f.question))) : el('p', { class: 'empty' }, 'No questions from the rules.'),
        ),
        el(
          'section',
          { class: 'side-card' },
          el('h2', {}, 'Your day'),
          el('p', { class: 'summary' }, plan.summary),
          // replaceChildren would print a bare null as the text "null", so spread an empty list instead.
          ...(plan.note ? [el('p', { class: 'tag' }, plan.note)] : []),
          el('ol', { class: 'timeline' }, ...plan.schedule.map((s) => el('li', {}, el('strong', {}, s.time), el('ul', {}, ...s.items.map((i) => el('li', {}, i)))))),
        ),
      ),
    ),
    medTable,
    el(
      'div',
      { class: 'results-actions' },
      el('button', { class: 'btn primary', onclick: () => window.print() }, 'Print for my pharmacist'),
      el('p', {}, 'Prints the warnings, your questions, your day and your full medicine list.'),
    ),
  );
}

// ---------- Start ----------

let MODE = 'mock';
api('/api/config').then(({ mode }) => {
  MODE = mode;
  $('mode').textContent = mode === 'mock' ? 'Mock AI' : 'Live AI';
  $('mode').classList.add(mode);
});

setLargeText(localStorage.getItem('pillo-large-text') === '1');
setTheme(document.documentElement.dataset.theme);
load();
// Show saved label photos again on the Scan tab.
for (const m of state.meds) {
  if (!m.imageUrl) continue;
  const { tile, caption } = addTile(m.imageUrl, m.drugName);
  tile.className = 'tile done';
  caption.textContent = m.drugName;
}
if (state.meds.length) $('scan-status').textContent = 'Your saved medicines are below and in Review.';
$('use-samples').disabled = state.samplesLoaded;
if (state.changes.length) renderChanges();
renderMeds();
showView({ focus: false });
