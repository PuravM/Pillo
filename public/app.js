// Pillo front end. One page, four steps, all state in memory.

const PATIENT = { name: 'Margaret Ellis', age: 74 };
const SAMPLE_FILES = ['1-lisinopril', '2-metformin', '3-ibuprofen', '4-acetaminophen-pm', '5-acetaminophen-es'];

const state = {
  meds: [], // { id, drugName, ingredients:[{name,mg}], unitsPerDose, timesPerDay, asNeeded, directions, prescriber, unsureFields, confirmed, source }
  changes: [], // proposed visit changes, each with a status: pending | accepted | rejected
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

// ---------- 1. Scan ----------

async function scanFiles(files) {
  $('scan-status').textContent = `Reading ${files.length} label${files.length === 1 ? '' : 's'}…`;
  for (const file of files) {
    $('thumbs').append(el('img', { src: URL.createObjectURL(file), alt: file.name, title: file.name }));
    const form = new FormData();
    form.append('image', file);
    try {
      const label = await api('/api/scan-label', { method: 'POST', body: form });
      if (label.error) {
        state.meds.push(blankMed({ drugName: file.name, unsureFields: ['drugName', 'ingredients'], readError: label.error }));
      } else {
        state.meds.push({ ...blankMed(), ...label, source: 'label' });
      }
    } catch (err) {
      state.meds.push(blankMed({ drugName: file.name, readError: err.message }));
    }
    renderMeds();
  }
  $('scan-status').textContent = 'Done. Now check each one below.';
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

$('use-samples').addEventListener('click', async () => {
  const files = await Promise.all(
    SAMPLE_FILES.map(async (name) => {
      const blob = await (await fetch(`samples/${name}.svg`)).blob();
      return new File([blob], `${name}.svg`, { type: 'image/svg+xml' });
    }),
  );
  scanFiles(files);
});

// ---------- 2. Confirm ----------

const ingredientsToText = (ings) => ings.map((i) => `${i.name} ${i.mg ?? ''}`.trim()).join(', ');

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

function field(med, key, label, input) {
  const unsure = med.unsureFields?.includes(key);
  return el('label', { class: `field ${unsure ? 'unsure' : ''}` }, el('span', {}, label, unsure ? ' ⚠ AI unsure, check the bottle' : ''), input);
}

function medCard(med) {
  const update = (patch) => {
    Object.assign(med, patch, { confirmed: false });
    renderMeds();
  };
  const input = (key, type = 'text') =>
    el('input', { type, value: med[key] ?? '', onchange: (e) => update({ [key]: type === 'number' ? Number(e.target.value) : e.target.value }) });

  return el(
    'div',
    { class: `card med ${med.confirmed ? 'confirmed' : ''} ${med.stopped ? 'stopped' : ''}` },
    med.readError ? el('p', { class: 'error' }, med.readError) : null,
    med.source === 'visit' ? el('p', { class: 'tag' }, 'Added from visit recording') : null,
    el(
      'div',
      { class: 'grid' },
      field(med, 'drugName', 'Medicine', input('drugName')),
      field(
        med,
        'ingredients',
        'Active ingredients (name mg, comma separated)',
        el('input', { value: ingredientsToText(med.ingredients), onchange: (e) => update({ ingredients: textToIngredients(e.target.value) }) }),
      ),
      field(med, 'unitsPerDose', 'Tablets per dose', input('unitsPerDose', 'number')),
      field(med, 'timesPerDay', 'Times per day (max if as needed)', input('timesPerDay', 'number')),
      field(med, 'directions', 'Directions', input('directions')),
      field(med, 'prescriber', 'Prescriber', input('prescriber')),
    ),
    el(
      'div',
      { class: 'row' },
      el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: med.asNeeded, onchange: (e) => update({ asNeeded: e.target.checked }) }), ' Only as needed'),
      el(
        'label',
        { class: 'check confirm' },
        el('input', {
          type: 'checkbox',
          checked: med.confirmed,
          onchange: (e) => {
            med.confirmed = e.target.checked;
            renderMeds();
          },
        }),
        ' I checked this against the bottle',
      ),
      el(
        'button',
        {
          class: 'link',
          onclick: () => {
            state.meds = state.meds.filter((m) => m !== med);
            renderMeds();
          },
        },
        'Remove',
      ),
    ),
  );
}

function renderMeds() {
  const active = state.meds.filter((m) => !m.stopped);
  $('meds').replaceChildren(...active.map(medCard));
  if (!active.length) $('meds').append(el('p', { class: 'empty' }, 'No medicines yet.'));
}

$('add-med').addEventListener('click', () => {
  state.meds.push(blankMed());
  renderMeds();
});

// ---------- 3. Record visit ----------

let recorder = null;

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
      $('record').textContent = '● Record';
      $('record').classList.remove('recording');
      transcribe(new Blob(chunks, { type: recorder.mimeType }));
    };
    recorder.start();
    $('record').textContent = '■ Stop recording';
    $('record').classList.add('recording');
    $('visit-status').textContent = 'Recording… ask your doctor first, and press stop when done.';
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
    $('visit-status').textContent =
      MODE === 'mock' ? 'Mock mode: every recording transcribes to the sample visit.' : 'Transcribed. Read it and fix any mistakes.';
  } catch (err) {
    $('visit-status').textContent = err.message;
  }
}

$('use-sample-visit').addEventListener('click', async () => {
  const { transcript } = await api('/api/sample-visit');
  $('transcript').value = transcript;
  $('visit-status').textContent = 'Loaded the sample cardiology visit.';
});

$('find-changes').addEventListener('click', async () => {
  try {
    const { changes } = await postJson('/api/visit-changes', { transcript: $('transcript').value, meds: state.meds });
    state.changes = changes.map((c) => ({ ...c, id: crypto.randomUUID(), status: c.verified ? 'pending' : 'unverified' }));
    renderChanges();
  } catch (err) {
    $('visit-status').textContent = err.message;
  }
});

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

function renderChanges() {
  if (!state.changes.length) {
    $('changes').replaceChildren(el('p', { class: 'empty' }, 'No medicine changes found. If your doctor changed something, add it by hand above.'));
    return;
  }
  $('changes').replaceChildren(
    ...state.changes.map((c) =>
      el(
        'div',
        { class: `card change ${c.status}` },
        el('strong', {}, describeChange(c)),
        el('blockquote', {}, `“${c.quote}”`),
        c.status === 'unverified'
          ? el('p', { class: 'error' }, "Pillo couldn't find these words in the transcript, so this change was not used.")
          : null,
        c.note ? el('p', { class: 'error' }, c.note) : null,
        c.status === 'pending'
          ? el(
              'div',
              { class: 'row' },
              el(
                'button',
                {
                  onclick: () => {
                    c.note = applyChange(c);
                    c.status = c.note ? 'rejected' : 'accepted';
                    renderChanges();
                  },
                },
                'Accept',
              ),
              el(
                'button',
                {
                  class: 'secondary',
                  onclick: () => {
                    c.status = 'rejected';
                    renderChanges();
                  },
                },
                'Reject',
              ),
            )
          : el('p', { class: 'tag' }, c.status === 'accepted' ? '✓ Added to your list' : c.status === 'rejected' ? 'Not applied' : ''),
      ),
    ),
  );
}

// ---------- 4. Check ----------

$('check').addEventListener('click', async () => {
  const active = state.meds.filter((m) => !m.stopped);
  const unconfirmed = active.filter((m) => !m.confirmed);
  if (!active.length) {
    $('results').replaceChildren(el('p', { class: 'error' }, 'Add your medicines first.'));
    return;
  }
  if (unconfirmed.length) {
    $('results').replaceChildren(
      el('p', { class: 'error' }, `Please confirm ${unconfirmed.map((m) => m.drugName || 'unnamed medicine').join(', ')} in step 2 first. Pillo only checks what you've confirmed.`),
    );
    return;
  }
  try {
    const { flags, plan } = await postJson('/api/check', { meds: active, patient: PATIENT });
    renderResults(flags, plan, active);
  } catch (err) {
    $('results').replaceChildren(el('p', { class: 'error' }, err.message));
  }
});

function renderResults(flags, plan, meds) {
  const reds = flags.filter((f) => f.level === 'red');
  const nameOf = (id) => meds.find((m) => m.id === id)?.drugName;
  $('results').replaceChildren(
    reds.length
      ? el(
          'div',
          { class: 'urgent' },
          el('strong', {}, `${reds.length} urgent issue${reds.length === 1 ? '' : 's'}. Call your pharmacist or doctor today, before your next dose.`),
          el('p', {}, "Don't stop a prescribed medicine on your own. If you think you've taken too much acetaminophen, call Poison Control at 1-800-222-1222. In an emergency, call 911."),
        )
      : el('div', { class: 'ok' }, 'No problems found by Pillo’s rules. Pillo only knows a few medicines, so still review your list with your pharmacist.'),
    el('h3', {}, 'What Pillo found'),
    ...flags.map((f) =>
      el(
        'div',
        { class: `card flag ${f.level}` },
        el('span', { class: 'level' }, f.level === 'red' ? 'Urgent' : 'Check'),
        el('strong', {}, f.title),
        el('p', {}, f.detail),
        el('p', { class: 'meds-involved' }, 'Involves: ', [...new Set(f.medIds.map(nameOf))].join(', ')),
      ),
    ),
    el('h3', {}, 'Questions to ask your pharmacist'),
    el('ol', {}, ...flags.map((f) => el('li', {}, f.question))),
    el('h3', {}, 'Your daily schedule'),
    el('p', {}, plan.summary),
    plan.note ? el('p', { class: 'tag' }, plan.note) : null,
    ...plan.schedule.map((s) => el('div', { class: 'slot' }, el('strong', {}, s.time), el('ul', {}, ...s.items.map((i) => el('li', {}, i))))),
    el('button', { class: 'secondary', onclick: () => window.print() }, 'Print for my pharmacist'),
  );
  $('results').scrollIntoView({ behavior: 'smooth' });
}

// ---------- Start ----------

let MODE = 'mock';
api('/api/config').then(({ mode }) => {
  MODE = mode;
  $('mode').textContent = mode === 'mock' ? 'Mock AI' : 'Live AI';
  $('mode').classList.add(mode);
});
renderMeds();
