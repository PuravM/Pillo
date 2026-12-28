# Pillo

**Your medicines, checked and explained.** A patient-facing prototype (Track A).

> Prototype only. All data is synthetic. Not medical advice.

![Pillo home page: Margaret's five pill bottles, with the two acetaminophen bottles flagged for up to 4,000 mg a day](docs/screenshot.png)

## Run it

```bash
git clone https://github.com/PuravM/Pillo.git && cd Pillo
npm install
npm start          # http://localhost:3000
npm test           # 11 tests: safety rules + AI guardrails
```

Needs Node 22+. Runs in **mock mode** with no API key. To try live mode, copy `.env.example` to `.env` and add a free `GEMINI_API_KEY` (live mode is written but untested; use PNG/JPG label photos, since the bundled samples are SVG).

**Demo path:** Try it with Margaret's bottles → Review: fix the lisinopril strength (AI read 40 mg, label says 10 mg; the card stays locked until you do) and confirm each card → Visit: Use sample cardiology visit → Find medicine changes → Accept both → Results: Check my medicines. Expect 2 urgent and 4 "check" flags. Use ↺ in the top bar to start again.

**What's mocked:** label reading returns canned results for the 5 sample images; transcription always returns the sample visit; visit-change extraction is a keyword parser; the schedule is a template. Each mock imitates the output of a real Gemini call whose prompt is in `server/ai.js`.

## Problem

Older adults often take 5+ medicines from different prescribers plus over-the-counter products, and no one sees the whole list. Two common, preventable harms: the **same ingredient in two products** (acetaminophen in a sleep aid *and* a pain reliever, leading to liver damage) and **dangerous combinations** (a new blood thinner while still taking ibuprofen the cardiologist didn't know about). Medication changes also get lost between the visit and home: patients forget what was said.

## Solution

One flow that keeps a single, accurate medicine list and checks it:

1. **Scan** pill bottle labels. AI reads drug, strength, dose, frequency, prescriber.
2. **Confirm.** The patient checks each one against the bottle. Fields the AI was unsure about are highlighted.
3. **Record the visit.** AI transcribes it and proposes list changes ("start warfarin 5 mg"), each with the exact quote it came from. The patient accepts or rejects each one.
4. **Check.** Fixed rules flag duplicates, daily-maximum overdoses, interactions and age cautions, then Pillo produces a plain-language schedule and **questions to ask the pharmacist**, printable.

In the demo, the cardiologist starts warfarin. Pillo then flags it in red against the ibuprofen Margaret buys over the counter, and flags that her two acetaminophen products add up to 4,000 mg a day.

## Technical approach

Node + Express server, plain HTML/CSS/JS front end, no build step, no database (the list is saved in the browser's localStorage). The page is a home screen that explains Pillo, then four tabs (Scan, Review, Visit, Results), built for older eyes: Lexend font, large buttons, a larger-text toggle, dark mode, WCAG AA contrast, and a one-page printout for the pharmacist.

| Layer | File | Job |
|---|---|---|
| AI | `server/ai.js` | Reads labels, transcribes audio, extracts changes, words the schedule |
| Patient | `public/app.js` | Confirms every AI-read item; accepts or rejects every change |
| Rules | `server/rules.js` | **Decides every flag.** Deterministic and tested |
| Pharmacist / doctor | — | Makes every real decision |

**Guardrails on the AI:**
- It extracts, it never judges. No flag comes from the model.
- Every visit change must quote words that exist in the transcript, or it is not applied (stops invented changes).
- Schedule text is filtered for wording like "safe to" or "stop taking" and falls back to a template.
- Unknown drugs and missing numbers are flagged "can't check", never treated as safe.

## How I built with AI

_TODO (write in your own words)._ Tools: Claude Code for research and coding. Candidate correction moments:

- My first idea (a discharge-instructions explainer) turned out to be one of the most common hackathon projects, so I pivoted to medicines plus visit recording.
- Design decision: an early version would let the model judge interactions; I moved every safety decision into fixed, tested rules, because a model that's wrong 1% of the time on a bleeding risk is not acceptable.
- While testing, I marked lisinopril as checked while it still showed the misread 40 mg. I had the confirm button locked until each unsure field is edited or confirmed.
- The first UI worked but looked poor, so I redesigned it with Peel's design tokens and a home page, tabs and dark mode.

## Impact

- **Safety:** duplicate or interaction issues found per patient; % of red flags that a pharmacist agrees were real (precision) and issues pharmacists find that Pillo missed (recall).
- **Accuracy:** label fields the patient had to correct; visit changes accepted vs rejected.
- **Outcome:** medication-related ER visits and calls in a pilot group vs control; % of patients who bring the printout to the pharmacy.

## Limitations and risks

- **Tiny rule set.** ~10 drugs and 5 interactions. A real product needs a licensed, maintained drug database (e.g., RxNorm and a clinical interaction source) reviewed by pharmacists.
- **Misreads.** A misread strength is dangerous. A card can't be confirmed until every field the AI was unsure about is edited or confirmed, but a patient can still confirm a wrong value. Needs barcode/NDC lookup and pharmacy-record matching.
- **Missed or invented visit changes.** The quote check stops invented changes but not missed ones; recording also needs consent from everyone present.
- **False reassurance.** "No flags" can be read as "safe". The page says otherwise, but this needs user testing.
- **Before clinical use:** pharmacist review of all rules, HIPAA-compliant storage and AI vendor (BAA), accessibility and multilingual testing, and FDA software-as-a-medical-device assessment.

## Next steps (two more weeks)

1. Replace the demo rules with RxNorm normalisation and a real interaction source.
2. Test live mode on real photos of synthetic labels; measure field accuracy.
3. Pharmacist view: share the list and flags with the patient's pharmacy for review.
4. Usability test with 5 older adults; focus on the confirm step.
5. Reminders and refill tracking from the confirmed list.

## Time spent

_TODO: honest total._
