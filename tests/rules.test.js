import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkMedications, normalizeIngredient } from '../server/rules.js';

const med = (id, drugName, ingredients, unitsPerDose = 1, timesPerDay = 1) => ({
  id,
  drugName,
  ingredients,
  unitsPerDose,
  timesPerDay,
});

test('brand names map to the generic ingredient', () => {
  assert.equal(normalizeIngredient('Advil'), 'ibuprofen');
  assert.equal(normalizeIngredient('APAP'), 'acetaminophen');
  assert.equal(normalizeIngredient('mystery pill'), null);
});

test('a clean list gives no flags', () => {
  const flags = checkMedications([
    med('1', 'Lisinopril', [{ name: 'lisinopril', mg: 10 }]),
    med('2', 'Metformin', [{ name: 'metformin', mg: 500 }], 1, 2),
  ]);
  assert.deepEqual(flags, []);
});

test('acetaminophen from two products over the daily limit is red', () => {
  const flags = checkMedications([
    med('pm', 'Acetaminophen PM', [{ name: 'acetaminophen', mg: 500 }, { name: 'diphenhydramine', mg: 25 }], 2, 1),
    med('es', 'Acetaminophen ES', [{ name: 'acetaminophen', mg: 500 }], 2, 3),
  ]);
  const max = flags.find((f) => f.id === 'daily-max:acetaminophen');
  assert.equal(max.level, 'red');
  assert.match(max.title, /4,000 mg/);
  assert.ok(flags.some((f) => f.id === 'duplicate:acetaminophen'));
});

test('missing dose numbers are flagged, not assumed safe', () => {
  const flags = checkMedications([med('1', 'Acetaminophen', [{ name: 'acetaminophen', mg: 500 }], null, null)]);
  assert.equal(flags[0].id, 'daily-max-unknown:acetaminophen');
});

test('warfarin with ibuprofen is red', () => {
  const flags = checkMedications([
    med('w', 'Warfarin', [{ name: 'warfarin', mg: 5 }]),
    med('i', 'Ibuprofen', [{ name: 'Advil', mg: 200 }], 2, 3),
  ]);
  assert.equal(flags[0].id, 'interaction:warfarin:ibuprofen');
  assert.equal(flags[0].level, 'red');
});

test('unknown medicines are flagged as "can\'t check"', () => {
  const flags = checkMedications([med('x', 'Zorblex', [{ name: 'zorblexin', mg: 10 }])]);
  assert.equal(flags[0].id, 'unknown:x');
});

test('diphenhydramine is flagged only for patients 65 and over', () => {
  const meds = [med('d', 'Sleep aid', [{ name: 'diphenhydramine', mg: 25 }])];
  assert.equal(checkMedications(meds, { age: 40 }).length, 0);
  assert.equal(checkMedications(meds, { age: 74 })[0].id, 'age:diphenhydramine');
});
