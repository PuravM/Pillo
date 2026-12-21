import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractVisitChanges, quoteIsInTranscript, sampleVisit, readLabel } from '../server/ai.js';

test('sample visit yields start-warfarin and change-lisinopril, not metformin', async () => {
  const changes = await extractVisitChanges(await sampleVisit(), []);
  assert.deepEqual(
    changes.map((c) => [c.action, c.drugName, c.mg]),
    [
      ['add', 'Warfarin', 5],
      ['change', 'Lisinopril', 20],
    ],
  );
  assert.ok(changes.every((c) => c.verified));
});

test('an invented quote is not verified', () => {
  const t = 'Doctor: Keep taking the metformin as before.';
  assert.equal(quoteIsInTranscript('Stop the metformin today', t), false);
  assert.equal(quoteIsInTranscript('keep taking the METFORMIN', t), true);
});

test('mock label reader returns the deliberate lisinopril misread', async () => {
  const label = await readLabel({ originalname: '1-lisinopril.svg' });
  assert.equal(label.ingredients[0].mg, 40);
  assert.deepEqual(label.unsureFields, ['ingredients']);
});

test('unknown image asks the patient to type it in', async () => {
  const label = await readLabel({ originalname: 'holiday-photo.jpg' });
  assert.ok(label.error);
});
