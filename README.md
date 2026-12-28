# Pillo

**Every pill bottle, checked together.** A patient-facing prototype (Track A) for the Fabric Engineering & AI Internship.

Pillo reads your pill bottle labels and your doctor's visit, keeps one checked list of everything you take, and finds medicines that double up or clash. You get questions and a daily plan to take to your pharmacist.

> Prototype only. All data is synthetic (fictional patient Margaret Ellis, 74). Not medical advice.

**Demo video:** _add link_ · **Repo:** https://github.com/PuravM/Pillo

![Pillo home page: Margaret's five pill bottles, with the two acetaminophen bottles flagged for up to 4,000 mg a day](docs/screenshot.png)

## Problem

Margaret is 74. She takes five medicines: two from her family doctor and three she bought at the pharmacy. Two of the shop-bought ones, a sleep aid and a pain reliever, both contain acetaminophen. Taken as the labels allow, that's 4,000 mg a day, enough to damage her liver. Then her cardiologist starts warfarin, a blood thinner, not knowing she takes ibuprofen. Together they raise her risk of serious bleeding.

Nobody sees the whole list:

- **Shop-bought medicines aren't in any record.** No doctor prescribed them.
- **Doctors work in separate systems.** Each sees only part of the picture.
- **Changes happen after the visit.** A new prescription meets an old bottle at home, and patients forget what the doctor said.

## Solution

Pillo builds the list from what's actually in the cabinet, and checks it.

1. **Scan.** Photograph each pill bottle. AI reads the medicine, strength, dose and prescriber.
2. **Review.** Check each one against the bottle. Fields the AI wasn't sure about are highlighted, and the card can't be confirmed until you fix or confirm them.
3. **Visit.** Record your appointment. AI suggests changes to your list ("start warfarin 5 mg"), each with the doctor's exact words. You accept or reject each one.
4. **Results.** Fixed safety rules check for doubled ingredients, daily overdoses, risky pairs and age cautions. You get urgent warnings first, questions for your pharmacist, a daily plan and a printout.

**The key idea: the AI reads, rules decide, people confirm.** The AI never judges what is safe. Every warning comes from written rules a pharmacist can read and test, and anything Pillo doesn't recognise is flagged "can't check", never treated as safe.

![Pillo results: two urgent issues (4,000 mg of acetaminophen a day; warfarin with ibuprofen) and questions for the pharmacist](docs/results.png)

## Try it (about 2 minutes)

```bash
git clone https://github.com/PuravM/Pillo.git && cd Pillo
npm install
npm start          # open http://localhost:3000
npm test           # 11 tests: safety rules + AI guardrails
```

Needs Node 22+. Runs in **mock mode** with no API key, so the demo works the same every time.

| Tab | Do this | Notice |
|---|---|---|
| **Home** | Watch the shelf, then press **Try it with Margaret's bottles** | The two acetaminophen bottles get flagged: the problem in one picture |
| **Scan** | Nothing; the 5 sample labels are read for you | Each label is read and added to Margaret's list |
| **Review** | Lisinopril shows 40 mg, but its label photo says 10 mg. Change it to `lisinopril 10 mg`, then press **I checked this against the bottle** on each card | The button stays locked until you fix the field the AI was unsure about |
| **Visit** | **Use sample cardiology visit** → **Find medicine changes** → **Accept** both | Each change quotes the doctor; nothing changes until you accept |
| **Results** | **Check my medicines** | 2 urgent issues and 4 checks, questions for the pharmacist, a daily plan, **Print for my pharmacist** |

The top bar has **AA** (larger text), a moon (dark mode) and **↺** (start over). Your progress is saved in the browser, so press ↺ for a fresh demo.

**What's mocked:** label reading returns canned results for the 5 sample images; transcription always returns the sample visit; visit changes come from a keyword parser; the schedule is a template. Each mock stands in for a real Gemini call whose prompt is in `server/ai.js`. To try live mode, copy `.env.example` to `.env` and add a free `GEMINI_API_KEY` (written but untested; use PNG/JPG photos).

## Technical approach

Node + Express server, plain HTML/CSS/JS page, no build step, no database (the list is saved in the browser's localStorage). The page is built for older eyes: Lexend font, 56 px buttons, a larger-text toggle, dark mode, WCAG AA contrast, visible keyboard focus and a one-page printout.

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

I used **Claude Code** for research, coding and testing. I chose the problem, made the product and safety decisions, and reviewed each step before moving on. Claude explained every file to me so I can change the code myself.

- **Research and idea.** Claude scanned healthcare hackathon winners and Fabric's product. My first idea, a discharge-instructions helper, turned out to be one of the most common hackathon projects. The second suggestion, a check-in tool with a nurse triage queue, was too close to what Fabric already builds, so I pushed for something more original. I landed on Pillo, inspired by Peel (HackMIT 2026), and added the visit recorder myself.
- **Building.** Claude wrote the code in small steps: rules and tests first, then the AI layer with a mock mode (no API key needed), then the server and page. I decided early that the AI only reads and writes and never judges safety. Every flag comes from fixed rules in `server/rules.js` with tests, because a model that is wrong even 1% of the time about a bleeding risk is not acceptable.
- **Where I corrected the AI.** While testing the generated page, I marked lisinopril as "checked" while it still showed 40 mg. That's the misread the mock plants on purpose (the label says 10 mg). The confirm step looked safe but let me skip the one field that mattered. I had Claude lock the confirm button until every field the AI was unsure about is edited or confirmed on its own.
- **Design.** The first page worked but looked poor. I asked for a redesign based on Peel's look, a home page that explains the product, and tabs. Later I added dark mode, an easier-to-read font (Lexend) and a larger-text button for older users.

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

About **2¼ hours** in total:

- **Research and choosing the idea:** about 15 minutes
- **Core prototype** (rules, tests, AI layer, server, page, README): about 1 hour
- **UI redesign, UX fixes and dark mode** (after the prototype worked): about 1 hour
