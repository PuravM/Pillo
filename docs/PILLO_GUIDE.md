# Pillo: Complete Guide

Everything about what Pillo is, how it works, how to run and demo it, and how to change it.

---

## 1. What Pillo is, in one minute

Pillo is a patient-facing web app (Track A) for people who take several medicines from different doctors.

It does four things, in one flow:

1. **Scan.** You upload photos of your pill bottles. AI reads each label.
2. **Confirm.** You check what the AI read against the bottle and fix mistakes.
3. **Record.** You record your doctor visit. AI turns it into a transcript and suggests changes to your medicine list ("start warfarin 5 mg"). You accept or reject each one.
4. **Check.** Fixed safety rules check the final list for danger. Pillo gives you a daily schedule and questions to ask your pharmacist.

**The big idea:** the AI *reads and writes*. It never *decides* what is safe. Fixed, tested rules decide. The patient confirms. The pharmacist or doctor makes the real call.

---

## 2. The problem

- Older adults often take 5+ medicines from different doctors, plus things they buy over the counter. Nobody sees the whole list.
- Two common, preventable harms:
  - **Same ingredient twice.** Acetaminophen is in many sleep aids *and* pain relievers. Taking both can exceed the daily limit and damage the liver.
  - **Dangerous combinations.** A cardiologist starts a blood thinner (warfarin) without knowing the patient takes ibuprofen from the shop. Together they raise bleeding risk.
- Changes get lost between the visit and home. Patients forget what the doctor said.

---

## 3. How to run it

```bash
git clone https://github.com/PuravM/Pillo.git
cd Pillo
npm install
npm start        # opens on http://localhost:3000
npm test         # runs 11 tests
```

- Needs **Node 22 or newer**.
- Runs in **mock mode** by default. No API key, no cost.
- Live mode: copy `.env.example` to `.env` and set `GEMINI_API_KEY`. Live mode is written but **untested**. It needs PNG/JPG photos (the samples are SVG).
- `npm run dev` restarts the server when you edit a file.
- `npm run labels` regenerates the sample bottle images.

---

## 4. The demo script (for the 3–5 minute video)

| Time | Do | Say |
|---|---|---|
| 0:00 | Show the page | "Margaret is 74 (fictional). She takes 5 medicines from 2 doctors and the shop. Nobody sees the whole list." |
| 0:30 | **Use Margaret's 5 sample bottles** | "Pillo reads each label with AI." |
| 1:00 | Point at the yellow lisinopril field | "The AI misread 10 mg as 40 mg and flagged it was unsure. The check button stays locked until Margaret fixes or confirms that field." Fix it to 10, then press **I checked this against the bottle** on each card. |
| 1:45 | **Use sample cardiology visit**, then **Find medicine changes** | "The cardiologist starts warfarin and raises lisinopril. Each suggested change shows the exact words it came from. If the AI invents a change, the words won't be in the transcript and Pillo ignores it." |
| 2:30 | **Accept** both | "Nothing changes until Margaret says yes." |
| 2:45 | **Check my medicines** | "Two red flags. Her two acetaminophen products add up to 4,000 mg a day. And the new warfarin clashes with the ibuprofen the cardiologist didn't know about." |
| 3:30 | Scroll to questions and schedule, then **Print** | "Pillo never says 'stop taking this'. It sends her to the pharmacist with the right questions." |
| 4:00 | Show `rules.js` briefly | "Every flag comes from fixed, tested rules, not the AI." |

**Expected result after the demo path:**

| Level | Flag |
|---|---|
| Red | Up to 4,000 mg of acetaminophen a day |
| Red | Bleeding risk: warfarin + ibuprofen |
| Yellow | Acetaminophen is in 2 of your products |
| Yellow | Acetaminophen can make warfarin stronger |
| Yellow | May affect blood pressure and kidneys: lisinopril + ibuprofen |
| Yellow | Sleep aid ingredient not recommended over 65 |

---

## 5. How it's built

**Stack:** Node + Express server, plain HTML/CSS/JS page, no build step, no database. The list, visit notes and settings are saved in the browser (localStorage), so a refresh keeps them; "Start over" clears them (the light/dark and text-size choices stay). Nothing is stored on the server.

```
Pillo/
├── server/
│   ├── index.js      # Express server: 5 API routes, one per step
│   ├── ai.js         # The AI layer: prompts, mock mode, guardrails, Gemini client
│   └── rules.js      # The safety rules. Decides every flag.
├── public/
│   ├── index.html    # The page: home (what Pillo does) + 4 tabs: Scan, Review, Visit, Results
│   ├── app.js        # Page logic: tab navigation (URL hash), scan, confirm, record, check
│   ├── styles.css    # Styling: Peel-inspired colour tokens, Lexend font, dark mode, print layout
│   └── samples/      # 5 fictional pill bottle labels (SVG)
├── data/
│   ├── labels/fixtures.json   # What the mock AI "reads" from each sample label
│   └── sample-visit.txt       # The fictional cardiology visit transcript
├── scripts/make-labels.js     # Generates the sample label images
├── tests/
│   ├── rules.test.js # 7 tests for the safety rules
│   └── ai.test.js    # 4 tests for the AI layer and guardrails
└── .env.example      # GEMINI_API_KEY (server-side only)
```

### The page

- **Home** explains what Pillo does (an animated shelf of Margaret's bottles flags the acetaminophen overlap), then **four tabs**: Scan, Review, Visit, Results. The URL hash (`#review`) picks the tab, so the browser back button works. On phones the tabs become a bottom bar.
- **Built for older eyes:** Lexend font (designed for easy reading), 56 px buttons, a larger-text button (AA), and dark mode (moon/sun button; follows the device setting until you choose).
- **Accessibility:** colour contrast meets WCAG AA in both themes, keyboard focus is visible and moves to each page's heading, and animations stop if the device asks for reduced motion.
- **Print** shows only the results and the medicine table, black on white.

### Who does what

| Layer | Where | Job |
|---|---|---|
| AI | `server/ai.js` | Reads labels, transcribes audio, pulls out changes, words the schedule |
| Patient | `public/app.js` | Confirms every label; accepts or rejects every change |
| Rules | `server/rules.js` | Decides every red and yellow flag |
| Pharmacist / doctor | Outside the app | Makes every real decision |

---

## 6. Step by step: what happens under the hood

### Step 1: Scan

1. Browser sends each image to `POST /api/scan-label`.
2. `ai.readLabel()` runs.
   - **Mock:** looks up the file name in `data/labels/fixtures.json`. Unknown image → "Couldn't read this label. Please type it in."
   - **Live:** sends the image plus `LABEL_PROMPT` to Gemini. The prompt says: copy only what's printed, never guess a strength, list unsure fields.
3. Returns: `drugName`, `ingredients` (name + mg), `unitsPerDose`, `timesPerDay`, `asNeeded`, `directions`, `prescriber`, `unsureFields`.

### Step 2: Confirm

- Each medicine becomes an editable card, with the label photo next to the fields (click it to see it full size).
- Fields in `unsureFields` get an amber stripe and "Pillo wasn't sure. Check this on the bottle."
- **The card can't be checked while an unsure field is untouched.** The patient must edit it or tap "This matches the bottle" (`blockedReason()` in `app.js`). A card with no medicine name is also blocked.
- Checked cards fold into a short summary; the page moves to the next unchecked card. **Edit** opens a card again and un-checks it.
- Editing any field un-checks the card. Only checked cards are sent to step 4.
- "Add a medicine by hand" covers anything the scanner missed.

### Step 3: Record visit

1. **Record** uses the browser microphone (`MediaRecorder`). **Upload audio** takes a file. **Use sample cardiology visit** loads `data/sample-visit.txt`.
2. Audio goes to `POST /api/transcribe`.
   - **Mock:** always returns the sample visit.
   - **Live:** Gemini transcribes word for word.
3. The transcript is shown and editable.
4. **Find medicine changes** → `POST /api/visit-changes` → `ai.extractVisitChanges()`.
   - **Mock:** a keyword parser. For each doctor sentence that names a known drug, it looks for "start/add" → add, "stop/discontinue" → stop, "increase/lower/change" → change, and pulls out the mg. "Keep taking" is ignored. Patient sentences are ignored.
   - **Live:** Gemini with `VISIT_PROMPT`, which requires an exact quote for each change.
5. **Guardrail:** `quoteIsInTranscript()` checks that every change's quote really appears in the transcript. If not, the change is marked "unverified" and can't be accepted.
6. Patient taps **Accept** or **Reject**. Accept adds, stops or updates the medicine in the list.

### Step 4: Check

1. Page refuses to check if any medicine is unconfirmed.
2. `POST /api/check` sends confirmed medicines and the patient's age.
3. `checkMedications()` in `rules.js` returns the flags.
4. `ai.explainPlan()` writes the schedule.
   - **Mock:** a template groups medicines into Morning / Afternoon / Evening / Bedtime / As needed.
   - **Live:** Gemini writes it, then a wording filter blocks phrases like "safe to", "stop taking", "increase your dose". If blocked or if the AI fails, Pillo falls back to the template.
5. Page shows: an urgent banner if any red flag exists, each flag, questions for the pharmacist, the schedule, the full medicine table, and **Print for my pharmacist**. If the list changes after a check, a notice says the results are out of date.

---

## 7. The safety rules (`server/rules.js`)

| Rule | What it checks | Level |
|---|---|---|
| **Synonyms** | Brand → generic (Advil → ibuprofen, Tylenol → acetaminophen) | — |
| **Unknown drug** | Ingredient not in the rule set | Yellow: "can't check", never "safe" |
| **Duplicate** | Same ingredient in 2+ products | Yellow |
| **Daily max** | Acetaminophen total = tablets × mg × times per day across all products. Over 3,000 mg | Red |
| **Daily max unknown** | Missing numbers, so total can't be added up | Yellow |
| **Interactions** | warfarin + ibuprofen / naproxen / aspirin | Red |
| | warfarin + acetaminophen | Yellow |
| | lisinopril + ibuprofen / naproxen | Yellow |
| | sertraline + tramadol | Red |
| **Age caution** | Diphenhydramine at 65+ (Beers Criteria) | Yellow |

**Key principle:** missing or unknown information is always flagged. It is never treated as safe.

Flags are sorted red first. Each flag has: `id`, `level`, `title`, `detail`, `question` (for the pharmacist), `medIds`.

---

## 8. AI guardrails

1. **The AI extracts; it never judges.** No flag comes from the model.
2. **Patient confirmation.** Nothing the AI reads is used until the patient confirms it. A field the AI was unsure about must be edited or confirmed on its own first.
3. **Quote check.** Every visit change must point to real words in the transcript.
4. **Accept or reject.** Visit changes are suggestions only.
5. **Wording filter.** Schedule text can't say "safe" or tell the patient to stop or change a dose.
6. **Unknown means unknown.** Unknown drugs and missing numbers are flagged.
7. **Escalation, not instructions.** Red flags say "call your pharmacist or doctor today", give Poison Control (1-800-222-1222) and 911, and say "don't stop a prescribed medicine on your own".
8. **Keys stay on the server.** `GEMINI_API_KEY` is only read in `server/ai.js`.

---

## 9. What's mocked

| Part | Mock behaviour | What the real call would do |
|---|---|---|
| Label reading | Canned result per sample file name | Gemini reads the photo with `LABEL_PROMPT` |
| Transcription | Always returns the sample visit | Gemini transcribes the audio word for word |
| Visit changes | Keyword parser | Gemini with `VISIT_PROMPT`, exact quotes required |
| Schedule wording | Template | Gemini writes plain-language text, then the wording filter runs |

The lisinopril misread (40 mg instead of 10 mg) is **deliberate**, to show why confirmation matters.

All patient data is fictional: Margaret Ellis, 74, Riverside Pharmacy, Dr. Anika Patel, Dr. Lucas Chen.

---

## 10. How to make common changes (practice for the live interview)

### Add a new drug interaction

In `server/rules.js`, add to `INTERACTIONS`:

```js
{
  a: 'metformin',
  b: ['alcohol'],          // each name must also be in SYNONYMS
  level: 'yellow',
  title: 'Low blood sugar and lactic acidosis risk',
  detail: 'Drinking a lot of alcohol with metformin can be dangerous.',
  question: 'How much alcohol is OK with metformin?',
},
```

Then add the new drug to `SYNONYMS`, and add a test in `tests/rules.test.js`. Run `npm test`.

### Add a brand name

Add it to the right list in `SYNONYMS`, e.g. `ibuprofen: ['ibuprofen', 'advil', 'motrin', 'nurofen']`.

### Change the acetaminophen limit

Edit `DAILY_MAX_MG.acetaminophen.mg`. Update the test that expects 4,000 mg if needed.

### Add a new age caution

Add an entry to `AGE_CAUTIONS` with `minAge`, `title`, `detail`, `question`.

### Add a new sample bottle

1. Add a label to `scripts/make-labels.js` and run `npm run labels`.
2. Add the matching entry (same file name) to `data/labels/fixtures.json`.
3. Add the file name to `SAMPLE_FILES` in `public/app.js`.

### Block more unsafe wording

Edit the `UNSAFE_WORDING` regex in `server/ai.js`.

### Recognise more visit verbs

Edit the regexes in `mockExtract()` in `server/ai.js` (e.g. add "prescribe" synonyms).

---

## 11. Likely interview questions

**Why not let the AI check interactions?**
Because it can be confidently wrong, and a 1% error on a bleeding risk is unacceptable. Rules are predictable, testable and reviewable by a pharmacist. The AI does what it's good at: reading messy labels and speech.

**What if the AI misreads a label?**
Unsure fields are highlighted, and the patient must confirm each card. Next step: barcode/NDC lookup and matching against pharmacy records.

**What if the AI invents a change from the visit?**
The quote check. The change must quote real transcript words or it's not applied. The patient also accepts each one.

**What if it misses a change?**
That's not caught yet. The transcript is visible and editable, and medicines can be added by hand. A real version would confirm against the pharmacy's records.

**What if the patient just ticks everything?**
I found this myself while testing: I marked lisinopril as checked while it still said 40 mg. Now the check button stays locked until every unsure field is edited or confirmed on its own, and the label photo sits next to the fields. A patient can still confirm a wrong value, so the real fix is barcode/NDC lookup plus user testing.

**Why does "no flags" not mean safe?**
The rule set is tiny. The page says so explicitly. A real product needs a licensed drug database reviewed by pharmacists.

**How would you measure success?**
Red flags pharmacists agree with (precision), issues pharmacists find that Pillo missed (recall), label fields corrected, changes accepted vs rejected, and medication-related ER visits in a pilot.

**What's needed before real clinical use?**
Real drug database, pharmacist review of rules, HIPAA-compliant storage and an AI vendor that signs a BAA, consent for recording, accessibility and multilingual testing, FDA software-as-a-medical-device assessment.

**How does this relate to Fabric?**
Fabric combines conversational AI with physician-written clinical logic. Pillo uses the same pattern at small scale: AI for the conversation and reading, fixed rules for safety, humans for decisions. But it targets a different problem (medication safety between visits), not intake and triage.

---

## 12. Known limitations

- About 10 drugs and 5 interaction rules. Demo only.
- Mock mode can't really read labels or audio.
- Live mode is untested.
- Saving is browser-only (localStorage): no accounts, no sync between devices, and uploaded label photos aren't kept after a refresh (the sample ones are).
- No login, no pharmacist view, no reminders.
- The mock change parser only knows drugs in `SYNONYMS`.
- The full page flow was tested in a real browser (desktop and phone, light and dark mode). Live mode was not.

---

## 13. Next steps (two more weeks)

1. Replace the demo rules with RxNorm normalisation and a real interaction source.
2. Test live mode on photos of synthetic labels and measure field accuracy.
3. Pharmacist view: share the list and flags with the pharmacy.
4. Usability test with 5 older adults, focused on the confirm step.
5. Reminders and refill tracking from the confirmed list.

---

## 14. Submission checklist

- [x] Full demo flow tested in a browser (desktop and phone, light and dark)
- [ ] Click through it once yourself before recording
- [x] Write "How I built with AI" (README)
- [x] Fill in "Time spent" (README): about 2¼ hours
- [x] Add the demo video link at the top of the README (https://puravm.github.io/Pillo/, GitHub Pages from `docs/`)
- [ ] Practise one live change (e.g. add an interaction rule + test)
- [x] Record the 3–5 minute video (`docs/demo.mp4`, 3 min 13 s, narrated with captions)
- [ ] Repo is public (or grant access to `bradhess-fabric` and `xiaoyumiaostack`)
- [ ] Send repo link, video and README
