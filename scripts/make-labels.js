// Generates synthetic pill-bottle label images for the demo patient.
// All names, pharmacies and prescribers are fictional.
import { writeFile } from 'node:fs/promises';

const PATIENT = 'MARGARET ELLIS';

const labels = [
  {
    file: '1-lisinopril',
    header: 'RIVERSIDE PHARMACY  ·  Rx #204417',
    lines: ['LISINOPRIL 10 MG TABLETS', 'Take 1 tablet by mouth once daily', 'Qty: 30   Refills: 3', 'Dr. Anika Patel'],
  },
  {
    file: '2-metformin',
    header: 'RIVERSIDE PHARMACY  ·  Rx #204418',
    lines: ['METFORMIN 500 MG TABLETS', 'Take 1 tablet by mouth twice daily', 'with meals', 'Dr. Lucas Chen'],
  },
  {
    file: '3-ibuprofen',
    header: 'OVER THE COUNTER',
    otc: true,
    lines: ['IBUPROFEN 200 MG TABLETS (NSAID)', 'Pain reliever / fever reducer', 'Take 2 tablets every 6 hours as needed', 'Do not exceed 6 tablets in 24 hours'],
  },
  {
    file: '4-acetaminophen-pm',
    header: 'OVER THE COUNTER',
    otc: true,
    lines: ['NIGHTTIME PAIN RELIEF CAPLETS', 'Acetaminophen 500 mg / Diphenhydramine 25 mg', 'Take 2 caplets at bedtime', 'Do not use with other acetaminophen products'],
  },
  {
    file: '5-acetaminophen-es',
    header: 'OVER THE COUNTER',
    otc: true,
    lines: ['EXTRA STRENGTH PAIN RELIEVER', 'Acetaminophen 500 mg caplets', 'Take 2 caplets every 6 hours as needed', 'Do not exceed 6 caplets in 24 hours'],
  },
];

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

for (const l of labels) {
  const body = l.lines
    .map((t, i) => `<text x="24" y="${118 + i * 30}" font-size="${i === 0 ? 20 : 16}" font-weight="${i === 0 ? 700 : 400}">${esc(t)}</text>`)
    .join('\n  ');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="520" height="260" viewBox="0 0 520 260" font-family="Helvetica, Arial, sans-serif" fill="#111">
  <rect width="520" height="260" rx="14" fill="${l.otc ? '#fff7e8' : '#ffffff'}" stroke="#333" stroke-width="2"/>
  <rect width="520" height="44" rx="14" fill="${l.otc ? '#c2410c' : '#1d4ed8'}"/>
  <rect y="30" width="520" height="14" fill="${l.otc ? '#c2410c' : '#1d4ed8'}"/>
  <text x="24" y="29" font-size="15" font-weight="700" fill="#fff">${esc(l.header)}</text>
  <text x="24" y="78" font-size="14" fill="#555">${l.otc ? 'Owner: ' : 'Patient: '}${PATIENT} (FICTIONAL)</text>
  ${body}
</svg>
`;
  await writeFile(new URL(`../public/samples/${l.file}.svg`, import.meta.url), svg);
}
console.log(`Wrote ${labels.length} labels to public/samples/`);
