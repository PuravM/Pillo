// Hand-written safety rules.
//
// The AI never decides what is dangerous. It only reads labels and
// transcripts. Every red or yellow flag Pillo shows comes from this file,
// so the same medicine list always gives the same result.
//
// This is a tiny demo rule set, not a drug database. Anything it does not
// recognise is flagged as "can't check" rather than treated as safe.

// Canonical ingredient -> names it may appear under (generic and brand).
const SYNONYMS = {
  acetaminophen: ['acetaminophen', 'paracetamol', 'apap', 'tylenol'],
  ibuprofen: ['ibuprofen', 'advil', 'motrin'],
  naproxen: ['naproxen', 'aleve'],
  aspirin: ['aspirin', 'acetylsalicylic acid'],
  warfarin: ['warfarin', 'coumadin', 'jantoven'],
  diphenhydramine: ['diphenhydramine', 'benadryl'],
  lisinopril: ['lisinopril', 'zestril', 'prinivil'],
  metformin: ['metformin', 'glucophage'],
  sertraline: ['sertraline', 'zoloft'],
  tramadol: ['tramadol', 'ultram'],
};

const NSAIDS = ['ibuprofen', 'naproxen', 'aspirin'];

const INTERACTIONS = [
  {
    a: 'warfarin',
    b: NSAIDS,
    level: 'red',
    title: 'Bleeding risk',
    detail:
      'Warfarin thins the blood. Pain relievers like {b} also raise the risk of bleeding. Taken together, the risk of serious bleeding (for example in the stomach) goes up.',
    question: 'I take warfarin. Should I keep taking {b} for pain, or use something else?',
  },
  {
    a: 'warfarin',
    b: ['acetaminophen'],
    level: 'yellow',
    title: 'Acetaminophen can make warfarin stronger',
    detail:
      'Taking acetaminophen regularly for several days can increase the effect of warfarin. Your INR blood test may need checking.',
    question: 'How much acetaminophen is OK for me while I take warfarin?',
  },
  {
    a: 'lisinopril',
    b: ['ibuprofen', 'naproxen'],
    level: 'yellow',
    title: 'May affect blood pressure and kidneys',
    detail:
      '{b} can make lisinopril work less well and, together, can strain the kidneys.',
    question: 'Is {b} OK with my blood pressure medicine?',
  },
  {
    a: 'sertraline',
    b: ['tramadol'],
    level: 'red',
    title: 'Serotonin syndrome risk',
    detail:
      'Sertraline and tramadol both raise serotonin. Together they can cause a dangerous reaction (agitation, fever, fast heartbeat).',
    question: 'I take sertraline and tramadol. Is this combination right for me?',
  },
];

const DAILY_MAX_MG = {
  acetaminophen: {
    mg: 3000,
    why: 'Too much acetaminophen can cause serious liver damage. Pillo uses a conservative limit of 3,000 mg a day.',
  },
};

const AGE_CAUTIONS = {
  diphenhydramine: {
    minAge: 65,
    title: 'Sleep aid ingredient not recommended over 65',
    detail:
      'Diphenhydramine can cause confusion, dizziness and falls in older adults (AGS Beers Criteria).',
    question: 'Is there a safer option for sleep than diphenhydramine?',
  },
};

export function normalizeIngredient(name) {
  const n = String(name ?? '').toLowerCase().trim();
  if (!n) return null;
  for (const [canonical, names] of Object.entries(SYNONYMS)) {
    if (names.some((s) => n === s || n.includes(s))) return canonical;
  }
  return null;
}

export const KNOWN_DRUG_NAMES = Object.values(SYNONYMS).flat();

// Most this medicine could add per day, or null if the numbers are missing.
function dailyMg(med, mg) {
  const units = Number(med.unitsPerDose);
  const times = Number(med.timesPerDay);
  const strength = Number(mg);
  if (!units || !times || !strength) return null;
  return units * times * strength;
}

const fmt = (n) => n.toLocaleString('en-US');

export function checkMedications(meds, patient = {}) {
  const flags = [];
  // canonical ingredient -> [{ med, mg }]
  const byIngredient = new Map();

  for (const med of meds) {
    const unknown = [];
    for (const ing of med.ingredients ?? []) {
      const key = normalizeIngredient(ing.name);
      if (!key) {
        unknown.push(ing.name);
        continue;
      }
      if (!byIngredient.has(key)) byIngredient.set(key, []);
      byIngredient.get(key).push({ med, mg: ing.mg });
    }
    if (unknown.length || !(med.ingredients ?? []).length) {
      flags.push({
        id: `unknown:${med.id}`,
        level: 'yellow',
        title: `Pillo can't check ${med.drugName || 'this medicine'}`,
        detail:
          "It isn't in Pillo's small demo rule set, so Pillo can't say whether it's safe with your other medicines. Not flagged does not mean safe.",
        question: `Can you check ${med.drugName || 'this medicine'} against my other medicines?`,
        medIds: [med.id],
      });
    }
  }

  // Same ingredient in more than one product.
  for (const [ing, entries] of byIngredient) {
    const medIds = [...new Set(entries.map((e) => e.med.id))];
    if (medIds.length > 1) {
      flags.push({
        id: `duplicate:${ing}`,
        level: 'yellow',
        title: `${cap(ing)} is in ${medIds.length} of your products`,
        detail: `${entries.map((e) => e.med.drugName).join(' and ')} both contain ${ing}. It's easy to take more than you mean to.`,
        question: `Do I need all of these products that contain ${ing}?`,
        medIds,
      });
    }
  }

  // Daily maximums. Missing numbers are flagged, never assumed to be fine.
  for (const [ing, limit] of Object.entries(DAILY_MAX_MG)) {
    const entries = byIngredient.get(ing);
    if (!entries) continue;
    const lines = [];
    let total = 0;
    let incomplete = false;
    for (const { med, mg } of entries) {
      const d = dailyMg(med, mg);
      if (d === null) {
        incomplete = true;
        continue;
      }
      total += d;
      lines.push(`${med.drugName}: ${med.unitsPerDose} × ${mg} mg × ${med.timesPerDay}/day = ${fmt(d)} mg`);
    }
    const medIds = entries.map((e) => e.med.id);
    if (total > limit.mg) {
      flags.push({
        id: `daily-max:${ing}`,
        level: 'red',
        title: `Up to ${fmt(total)} mg of ${ing} a day`,
        detail: `${lines.join('; ')}. ${limit.why}`,
        question: `If I take everything as the labels allow, I could get ${fmt(total)} mg of ${ing} a day. What should my limit be?`,
        medIds,
      });
    } else if (incomplete) {
      flags.push({
        id: `daily-max-unknown:${ing}`,
        level: 'yellow',
        title: `Pillo couldn't add up your daily ${ing}`,
        detail: `Some dose numbers are missing. ${limit.why}`,
        question: `How much ${ing} am I taking in total each day?`,
        medIds,
      });
    }
  }

  for (const rule of INTERACTIONS) {
    const a = byIngredient.get(rule.a);
    if (!a) continue;
    for (const b of rule.b) {
      const bEntries = byIngredient.get(b);
      if (!bEntries) continue;
      flags.push({
        id: `interaction:${rule.a}:${b}`,
        level: rule.level,
        title: `${rule.title}: ${rule.a} + ${b}`,
        detail: rule.detail.replaceAll('{b}', b),
        question: rule.question.replaceAll('{b}', b),
        medIds: [...a, ...bEntries].map((e) => e.med.id),
      });
    }
  }

  const age = Number(patient.age);
  for (const [ing, caution] of Object.entries(AGE_CAUTIONS)) {
    const entries = byIngredient.get(ing);
    if (entries && age >= caution.minAge) {
      flags.push({
        id: `age:${ing}`,
        level: 'yellow',
        title: caution.title,
        detail: caution.detail,
        question: caution.question,
        medIds: entries.map((e) => e.med.id),
      });
    }
  }

  const order = { red: 0, yellow: 1 };
  return flags.sort((x, y) => order[x.level] - order[y.level]);
}

function cap(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
