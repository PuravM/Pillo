import express from 'express';
import multer from 'multer';
import * as ai from './ai.js';
import { checkMedications } from './rules.js';

const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

app.use(express.json({ limit: '1mb' }));
app.use(express.static(new URL('../public/', import.meta.url).pathname));

app.get('/api/config', (_req, res) => res.json({ mode: ai.MODE }));

// 1. Scan: one label photo in, extracted fields out. The patient confirms them next.
app.post('/api/scan-label', upload.single('image'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No image uploaded.' });
  res.json(await ai.readLabel(req.file));
});

// 3. Record: audio in, transcript out. The patient can read and edit it.
app.post('/api/transcribe', upload.single('audio'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No audio uploaded.' });
  res.json({ transcript: await ai.transcribe(req.file) });
});

app.get('/api/sample-visit', async (_req, res) => res.json({ transcript: await ai.sampleVisit() }));

// Proposed changes only. Nothing is applied until the patient accepts it.
app.post('/api/visit-changes', async (req, res) => {
  const { transcript = '', meds = [] } = req.body;
  if (!transcript.trim()) return res.status(400).json({ error: 'Transcript is empty.' });
  res.json({ changes: await ai.extractVisitChanges(transcript, meds) });
});

// 4. Check: rules decide the flags; AI only words the schedule.
app.post('/api/check', async (req, res) => {
  const { meds = [], patient = {} } = req.body;
  const flags = checkMedications(meds, patient);
  const plan = await ai.explainPlan(meds);
  res.json({ flags, plan });
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => console.log(`Pillo running at http://localhost:${port} (${ai.MODE} mode)`));
