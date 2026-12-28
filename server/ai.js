// The AI layer. It has four jobs: read a label photo, transcribe a visit,
// pull medicine changes out of a transcript, and word the daily schedule.
// It never decides what is safe; see rules.js for that.
//
// MOCK mode (no GEMINI_API_KEY): canned or rule-based answers so the demo
// runs offline for free. LIVE mode: the same prompts go to Gemini.
// Live mode is written but has not been tested against the real API.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { normalizeIngredient, KNOWN_DRUG_NAMES } from './rules.js';

const KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
export const MODE = KEY ? 'live' : 'mock';

const DATA = new URL('../data/', import.meta.url);

// ---------- Prompts (used in live mode; mock mode imitates their output) ----------

const LABEL_PROMPT = `You read a photo of a medicine bottle label.
Return JSON: {"drugName": string, "ingredients": [{"name": string, "mg": number}],
"unitsPerDose": number, "timesPerDay": number, "asNeeded": boolean,
"directions": string, "prescriber": string, "unsureFields": string[]}.
Rules:
- Copy only what is printed on the label. Never guess a strength or dose.
- For "as needed" medicines, timesPerDay is the maximum the label allows.
- If a field is missing or hard to read, set it to null and add its name to unsureFields.
- If this is not a medicine label, return {"error": "not a medicine label"}.`;

const TRANSCRIBE_PROMPT = `Transcribe this recording of a medical visit word for word.
Label speakers as "Doctor:" and "Patient:" when it is clear. Do not summarise or add anything.`;

const VISIT_PROMPT = `You read a transcript of a doctor or pharmacist visit and list
medicine changes the clinician clearly stated.
Return JSON: {"changes": [{"action": "add" | "stop" | "change", "drugName": string,
"mg": number | null, "timesPerDay": number | null, "directions": string,
"quote": string}]}.
Rules:
- Only include changes the clinician actually said. If unsure, leave it out.
- "quote" must be copied exactly, word for word, from the transcript.
- "Keep taking X" is not a change.
- Do not give advice. Do not add changes the patient asked about but the clinician did not make.`;

const EXPLAIN_PROMPT = `Write a daily medicine schedule for a patient in plain words
(6th grade reading level). Use only the medicines given.
Return JSON: {"summary": string, "schedule": [{"time": "Morning" | "Afternoon" | "Evening" | "Bedtime" | "As needed", "items": string[]}]}.
Rules:
- Do not tell the patient to start, stop or change any medicine.
- Do not say any medicine or combination is safe.
- Do not mention the safety flags; they are shown separately.`;

// ---------- Public functions ----------

export async function readLabel({ buffer, mimetype, originalname }) {
  if (MODE === 'live') {
    return gemini([{ text: LABEL_PROMPT }, inline(buffer, mimetype)]);
  }
  const fixtures = JSON.parse(await readFile(new URL('labels/fixtures.json', DATA), 'utf8'));
  const key = path.parse(originalname ?? '').name;
  return fixtures[key] ?? { error: "Couldn't read this label. Please type it in." };
}

export async function transcribe({ buffer, mimetype }) {
  if (MODE === 'live') {
    return gemini([{ text: TRANSCRIBE_PROMPT }, inline(buffer, mimetype)], { json: false });
  }
  // Mock: any recording "transcribes" to the sample visit.
  return sampleVisit();
}

export async function sampleVisit() {
  return readFile(new URL('sample-visit.txt', DATA), 'utf8');
}

export async function extractVisitChanges(transcript, meds) {
  const raw =
    MODE === 'live'
      ? (await gemini([{ text: `${VISIT_PROMPT}\n\nCurrent medicines: ${JSON.stringify(meds.map((m) => m.drugName))}\n\nTranscript:\n${transcript}` }])).changes ?? []
      : mockExtract(transcript);
  return raw.map((c) => ({ ...c, verified: quoteIsInTranscript(c.quote, transcript) }));
}

export async function explainPlan(meds) {
  const fallback = templatePlan(meds);
  if (MODE !== 'live') return fallback;
  try {
    const plan = await gemini([{ text: `${EXPLAIN_PROMPT}\n\nMedicines:\n${JSON.stringify(meds, null, 2)}` }]);
    const text = JSON.stringify(plan);
    if (UNSAFE_WORDING.test(text)) return { ...fallback, note: 'AI wording blocked by safety filter; showing template.' };
    return { ...plan, source: 'ai' };
  } catch {
    return { ...fallback, note: 'AI unavailable; showing template.' };
  }
}

// ---------- Safety checks on AI output ----------

// The AI must never tell the patient something is safe or to change a dose.
const UNSAFE_WORDING = /\b(stop taking|safe to|is safe|are safe|no need to|double (the|your) dose|increase your dose|decrease your dose|instead of your)\b/i;

// Every extracted change must point at words actually in the transcript.
// If the AI invents a change, its quote won't match and it is not applied.
export function quoteIsInTranscript(quote, transcript) {
  const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const q = norm(quote);
  return q.length >= 8 && norm(transcript).includes(q);
}

// ---------- Mock helpers ----------

// A keyword parser standing in for the LLM. Works sentence by sentence and
// only on drug names Pillo knows.
function mockExtract(transcript) {
  const changes = [];
  const sentences = transcript.split(/(?<=[.!?])\s+|\n/).map((s) => s.trim()).filter(Boolean);
  for (const s of sentences) {
    if (/^patient:/i.test(s)) continue;
    const lower = s.toLowerCase();
    const drug = KNOWN_DRUG_NAMES.find((n) => new RegExp(`\\b${n}\\b`).test(lower));
    if (!drug) continue;
    let action = null;
    if (/\b(start|begin|add|prescrib\w*|put you on)\b/.test(lower)) action = 'add';
    else if (/\b(stop|discontinue|quit|no longer|come off)\b/.test(lower)) action = 'stop';
    else if (/\b(increase|decrease|lower|raise|reduce|change|switch)\b/.test(lower)) action = 'change';
    if (!action) continue;
    const mg = lower.match(/(\d+(?:\.\d+)?)\s*mg/);
    const times = /twice|two times/.test(lower) ? 2 : /three times/.test(lower) ? 3 : /once/.test(lower) ? 1 : null;
    const ingredient = normalizeIngredient(drug);
    // Short, plain directions for the schedule (the full sentence stays in `quote`).
    const howOften = { 1: 'once a day', 2: 'twice a day', 3: 'three times a day' }[times];
    const when = /evening/.test(lower) ? 'in the evening' : /bedtime|at night/.test(lower) ? 'at bedtime' : '';
    const directions = [mg ? `Take ${mg[1]} mg` : 'Take as your doctor said', howOften, when].filter(Boolean).join(' ');
    changes.push({
      action,
      drugName: ingredient.charAt(0).toUpperCase() + ingredient.slice(1),
      mg: mg ? Number(mg[1]) : null,
      timesPerDay: times,
      directions,
      quote: s.replace(/^doctor:\s*/i, ''),
    });
  }
  return changes;
}

function timesOfDay(med) {
  const d = (med.directions ?? '').toLowerCase();
  if (med.asNeeded) return ['As needed'];
  if (/bedtime|at night/.test(d)) return ['Bedtime'];
  if (/evening/.test(d)) return ['Evening'];
  const n = Number(med.timesPerDay);
  if (n >= 3) return ['Morning', 'Afternoon', 'Evening'];
  if (n === 2) return ['Morning', 'Evening'];
  return ['Morning'];
}

function templatePlan(meds) {
  const slots = ['Morning', 'Afternoon', 'Evening', 'Bedtime', 'As needed'];
  const bySlot = Object.fromEntries(slots.map((s) => [s, []]));
  for (const med of meds) {
    const strength = (med.ingredients ?? []).map((i) => `${i.mg ?? '?'} mg`).join(' / ');
    for (const slot of timesOfDay(med)) {
      bySlot[slot].push(`${med.drugName} ${strength}: ${med.directions || 'see label'}`);
    }
  }
  return {
    summary: `You have ${meds.length} medicine${meds.length === 1 ? '' : 's'} on your list. Here is when you take each one.`,
    schedule: slots.filter((s) => bySlot[s].length).map((time) => ({ time, items: bySlot[time] })),
    source: 'template',
  };
}

// ---------- Gemini client (live mode) ----------

function inline(buffer, mimetype) {
  return { inline_data: { mime_type: mimetype, data: buffer.toString('base64') } };
}

async function gemini(parts, { json = true } = {}) {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': KEY },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: { temperature: 0, ...(json && { responseMimeType: 'application/json' }) },
    }),
  });
  if (!res.ok) throw new Error(`Gemini error ${res.status}`);
  const data = await res.json();
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') ?? '';
  return json ? JSON.parse(text) : text;
}
