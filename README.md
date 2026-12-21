# Pillo

**Your medicines, checked and explained.**

Pillo helps patients who take several medicines from different doctors keep one accurate list, catch dangerous duplicates and interactions, and remember what their doctor said about their medicines.

> Prototype only. Uses synthetic data. Not medical advice.

## The core flow

1. **Scan.** Upload photos of your pill bottles. AI reads each label (drug, dose, frequency, prescriber).
2. **Confirm.** You check what the AI read and fix mistakes. Nothing is trusted until confirmed.
3. **Record.** Record (or upload) a doctor or pharmacist visit. AI transcribes it and pulls out medicine changes ("start X", "stop Y", "lower dose of Z") as proposed edits to your list. You accept or reject each one.
4. **Check.** Fixed, hand-written safety rules (not the AI) check the final list for duplicate ingredients and known interactions.
5. **Explain.** A plain-language medicine schedule plus "questions to ask your pharmacist". Pillo never tells you to stop a medicine.

## Safety design

| Layer | Job |
|---|---|
| AI | Reads labels and transcripts. Drafts plain-language text. |
| Patient | Confirms every AI-extracted item before it's used. |
| Fixed rules | Decide what's flagged as dangerous. |
| Pharmacist / doctor | Makes every actual decision. |

## Status

Work in progress. See sections below as they're filled in.

## Problem
_TODO_

## Solution
_TODO_

## Technical approach
_TODO_

## How I built with AI
_TODO_

## Impact
_TODO_

## Limitations and risks
_TODO_

## Next steps
_TODO_

## Time spent
_TODO_
