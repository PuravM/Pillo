# Pillo Agent Notes

Pillo is a take-home prototype for the Fabric Engineering & AI Internship (Track A, patient-facing). It is not part of the Pulsera workspace.

- Repo: https://github.com/PuravM/Pillo (public). Local path: `~/Pillo`.
- Read `docs/PILLO_GUIDE.md` (full guide) and the latest `docs/session-*.md` (session summary) before making changes.
- Run: `npm install && npm start` (http://localhost:3000). Test: `npm test`. Node 22+.

## Architecture rules

- **The AI never decides what is safe.** Every red or yellow flag comes from `server/rules.js`. Do not move safety decisions into prompts or model output.
- AI work (label reading, transcription, visit-change extraction, schedule wording) lives in `server/ai.js`. Each function has a mock path and a live Gemini path.
- Mock mode is the default (no `GEMINI_API_KEY`). Live mode is written but untested.
- Unknown drugs and missing numbers must be flagged as "can't check", never treated as safe.
- Visit changes must quote the transcript (`quoteIsInTranscript`) and need patient acceptance.
- Keep `GEMINI_API_KEY` server-side. Never expose it in `public/`.
- Add or update a test in `tests/` for every rule change.

## Scope rules

- Synthetic data only (fictional patient Margaret Ellis, 74). Never add real patient data.
- Do not commit the assessment PDF or its text; it is marked confidential.
- Keep the scope narrow: one end-to-end flow. The brief caps total time at 3 hours, so prefer small, explainable changes.
- The user must understand and live-edit this code in an interview. Explain changes simply, and prefer plain readable code over clever abstractions.
- End commit messages with: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
