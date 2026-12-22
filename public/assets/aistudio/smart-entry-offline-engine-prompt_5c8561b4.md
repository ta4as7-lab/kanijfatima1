# Smart Entry: ১০০% অফলাইন ইঞ্জিন (AI ছাড়া) + শেখার সিস্টেম

এই প্রম্পটটা আগের "AI engine" প্রম্পট আর AI-ফিক্স প্রম্পটগুলোর জায়গায় নেবে। সেগুলো আর চালানোর দরকার নেই।
AI Studio-তে নিচের "PROMPT" অংশ পুরোটা পেস্ট করো।

---

## PROMPT

You are updating my existing Capacitor + React + Vite app ("Amar Hisab"). Build a fully OFFLINE Smart Entry on the Home page. NO AI, NO network, NO API key, NO fetch of any kind. It must understand misspellings (e.g. "cofi" -> Coffee), detect amount and quantity, suggest the closest category/sub-category options, offer Save, and LEARN from what I save (including expenses I add manually through the normal Add Expense form). Apply EXACTLY what is below. Do not refactor or rename existing code and do not touch unrelated files. Do NOT edit `aiClient.ts`, `AiKeySheet.tsx` or the Settings AI-key section (leave them as they are). Do not use the old `SmartAddBar.tsx` / `SmartEntryPanel.tsx`. When done, make sure `npm run lint` (tsc --noEmit) passes and list the files changed or created.

### 1. What the user gets
A Smart Entry bar at the top of the Home page (above `HomeView`). I type in Bengali, English or Banglish, e.g.:
- `cofi 30`
- `tomatoes 3kg 340`
- `ruti 20 dim 3 ta 36 bkash`
- `ricsa 40, mobail rechage 100 kal`
- `রিকশা ৪০`

Below the input a preview list appears (live, after a 150 ms debounce while typing, and on Enter/Send). For each detected item it shows the corrected name, amount, account, date, and the best category suggestions. I can fix anything and press Save.

### 2. Files
Create:
- `src/utils/offlineKeywords.ts`: seed dictionary.
- `src/utils/offlineLearn.ts`: learning store.
- `src/utils/offlineDetect.ts`: the engine (pure TypeScript, no React).
- `src/components/SmartEntryBar.tsx`: the UI (if a file with this name already exists from an earlier attempt, REPLACE its whole content).
Edit:
- `src/App.tsx`: wire the bar on Home and call the learning function inside `handleSaveExpense` (details in section 6).

### 3. Engine: `offlineDetect.ts`
Export `detectEntries(text, ctx): DetectedItem[]` where ctx has `expenses`, `customCategories`, `customParentCategories`, `categoryOverrides`, `bazarCatalog` (from `resolveBazarCatalog`), `lastUsedAccount`, `lang`.

**3.1 Splitting into items.** Split on commas, new lines, `+`, `;`, ` and `, ` ar `, `এবং`, `আর`. If there is no separator but the text looks like repeated "word number" pairs (e.g. `ruti 20 dim 3 ta 36`), split smartly: a new item starts at a word that follows a number which is NOT attached to a unit.

**3.2 Amount, quantity, account, date.**
- Reuse `parseAmountAndDate()` and `parseAccount()` from `src/utils/smartEntry.ts` (supports Bengali digits, tk/taka/টাকা, today/yesterday words).
- Quantity detection: a number directly followed by (or attached to) a unit is a QUANTITY, not the amount. Units: kg, g, gm, gram, ltr, l, litre, ml, pcs, pc, piece, ta, ti, pis, dozen, dz, hali, কেজি, গ্রাম, লিটার, পিস, টা, টি, ডজন, হালি, প্যাকেট, packet. Keep the quantity in the note (e.g. "Tomatoes 3kg").
- Amount rule, in priority: (1) a number with tk/taka/৳/টাকা, (2) the LAST standalone number that is not a quantity and not a date, (3) if only one number exists and it has no unit, it is the amount.
  Example: `tomatoes 3kg 340` -> note "Tomatoes 3kg", amount 340. `ruti 20 dim 3 ta 36` -> "Ruti" 20 and "Dim 3 ta" 36.
- If no amount is found, set `amount = null` and flag `missingAmount`.
- Account default: `lastUsedAccount` if it is bkash/bank/cash, else cash. Date default: today.

**3.3 Spelling correction + matching (the core).** Build the word dictionary once (cache it, rebuild when categories/expenses change) from:
1. Category and sub-category names (bn + en) and keyword lists already present in `src/utils/categories.ts` (including custom categories/parents and overrides).
2. Bazar catalog item names (bn + en).
3. `NOTE_TYPO_MAP` in `smartEntry.ts`.
4. The seed keywords in `offlineKeywords.ts`.
5. The learned store (section 4) and the notes of my past expenses (use the last 500).

For every word in an item (ignore the amount/quantity/account/date tokens), find the best match with a combined score:
- Normalize: lowercase, trim, collapse repeated letters ("coffeee" -> "cofee"), remove punctuation, Bengali digits -> English digits.
- Exact match: score 1.0.
- Prefix match (typed word is at least 3 letters and is a prefix of a dictionary word): 0.85.
- Damerau-Levenshtein (counts a swapped adjacent pair as 1 edit; implement it yourself or extend the existing `levenshtein`): similarity = 1 - dist/maxLen. Allowed edits: 1 for length 3 to 4, 2 for length 5 to 7, 3 for length 8+.
- Phonetic key for Banglish/English so "cofi", "kofi", "coffe" meet "coffee": lowercase; ph->f; c before e/i/y -> s; otherwise c/q/ck->k; z->j; w->v; x->ks; collapse doubled letters; drop vowels except the first letter; compare keys for equality (score 0.8).
- Bigram (Dice) similarity as a tie-breaker.
- Only accept a correction when the final score is at least 0.7. Never auto-correct pure numbers, Bengali-script words (use them as they are, but still match them against bn names), or words of 1 to 2 letters.
- The corrected display note replaces the typed word with the dictionary's canonical spelling (English words in Title Case, e.g. "Coffee"). Keep the original text in `originalText` and set `corrected = true` when something changed.

Also add `src/utils/offlineKeywords.ts` with a seed map for common Bangladeshi daily items, in English, Banglish and Bengali, pointing to EXISTING category ids only. FIRST read `src/utils/categories.ts` to learn the real parent/sub ids and names, then write the seed map to them (rice/chal, dal, ruti, paratha, dim, mach, murgi, biryani, tea/cha, coffee, snacks, fuchka, rickshaw, cng, bus, uber, pathao, mobile recharge/flexiload, internet/wifi, electricity, gas, house rent, medicine/oushudh, doctor, tuition, books, haircut, etc.). At module load, verify in development that every id in the seed exists and skip (never crash on) any that does not.

**3.4 Category suggestions.** For each item return `suggestions: { parentId, subId, score, reason }[]` (top 3, no duplicates), ranked by:
1. Learned mapping for the same corrected word or the same full note (highest weight; more uses = higher; recent = slightly higher).
2. Seed/category keyword match from 3.3 (score from the match quality).
3. My history: sub-categories I used most for notes containing that word.
4. Fallback: `others > general`, with `score = 0`.
The best suggestion is preselected. `confidence` = top score. If the top two are very close, mark `ambiguous = true` so the UI visually hints "choose".

Return type `DetectedItem`: `{ key, rawText, note, originalText?, corrected, quantityText?, amount: number | null, missingAmount, account, date, suggestions, selected: {parentId, subId}, confidence, ambiguous }`.

### 4. Learning: `offlineLearn.ts`
Stored only on the device in localStorage key `hisab_offline_learn_v2` (JSON). Do not include it in any server/API call. Structure:
- `words[normalizedWord] = { parentId, subId, count, lastUsed }`, one entry per word per category; if a word maps to several categories keep a small list ordered by weight.
- `notes[normalizedFullNote] = { parentId, subId, count, lastUsed }`.
- `aliases[typedWord] = canonicalWord` (typo -> correct word), learned when I edit a row's note and the new word is a dictionary word.
Exports: `learnFromExpense(note, parentId, subId, weight = 1)`, `learnAlias(typed, canonical)`, `lookupLearned(word | note)`, `bootstrapFromHistory(expenses)`, `clearLearned()`.
Rules:
- Ignore stop-words, numbers, units, account words and words shorter than 3 letters when learning words.
- Weights: a normal save = +1; when I CHANGE the preselected suggestion in the preview = +3 (a correction counts the most); a newer choice should win over very old ones for the same word (decay: halve the old count when a different category is chosen).
- Cap total entries at 1500 and drop the least recently used when over the cap. Wrap storage in try/catch.
- `bootstrapFromHistory(expenses)` runs once (flag `hisab_offline_learn_bootstrapped`) after the app loads data, and learns from my existing expenses that have a note (last 500), with weight 1, without overwriting stronger learned entries.

### 5. UI: `SmartEntryBar.tsx`
Props: `lang, defaultAccount, expenses, customCategories, customParentCategories, categoryOverrides, bazarCatalog, onCreateCustomCategory?, onSave, onNotify`.
- Compact one-line input with a sparkle icon. Placeholder: "লিখুন: cofi 30, ruti 20..." / "Type: cofi 30, ruti 20...". Send button; Enter works. No key button, no spinner, no AI wording anywhere. Match the app's look (pink `#E2136E` accent, rounded-[18px] cards, light + dark mode, bn/en via `lang`).
- Preview card titled "Check & save" with item count and a close (X). One row per item:
  - Editable name field and editable amount field. If a spelling fix was made show a small badge "ঠিক করা হয়েছে" with the original text in small grey.
  - Quantity text (e.g. "3kg") shown as a small chip near the name.
  - Category area: the 3 suggestion chips as `emoji Parent › Sub`; the selected one is highlighted; tapping a chip selects it. A "আরও / More" chip opens the existing `CategoryPicker` for any category. If `ambiguous`, show a thin hint "একাধিক মিল পাওয়া গেছে".
  - Account select and date input, same style as the Add Expense sheet.
  - Remove (X) button for the row.
  - If `missingAmount`, highlight the amount field and block saving that row until filled.
- Footer: total amount, "Cancel", and "Save all" (disabled while saving; guard against double taps).
- On Save all: call `onSave(entry)` for each item (same entry shape the existing `handleSaveExpense` expects, with `note` = corrected note including the quantity text, `category` = selected parent, `subCategory` = selected sub, `account`, `date`, `amount`). Then `onNotify` a short success toast and clear the input.
- When I change the selected category in a row (different from the preselected one), remember it in the row state so the save step can pass a stronger learning weight (+3). When I edit the note text of a row, call `learnAlias(originalTypedWord, newWord)` on save when the new word exists in the dictionary.

### 6. Wiring in `src/App.tsx`
1. `import { SmartEntryBar } from './components/SmartEntryBar';` and `import { learnFromExpense, bootstrapFromHistory } from './utils/offlineLearn';`
2. On Home, as the FIRST child inside the `{activeTab === 'home' && ( <> ... </> )}` fragment, before `<HomeView`, render:
```tsx
<SmartEntryBar
  lang={lang}
  defaultAccount={
    (['bkash', 'bank', 'cash'].includes(data.settings.lastUsedAccount)
      ? data.settings.lastUsedAccount
      : 'cash') as 'bkash' | 'bank' | 'cash'
  }
  expenses={data.expenses}
  customCategories={data.customCategories}
  customParentCategories={data.customParentCategories}
  categoryOverrides={data.categoryOverrides}
  bazarCatalog={resolveBazarCatalog(data.bazarCustomNodes, true)}
  onCreateCustomCategory={handleCreateCustomCategory}
  onSave={(entry, editId, options) => handleSaveExpense(entry, editId, options)}
  onNotify={notify}
/>
```
3. Inside `handleSaveExpense`, after an expense is saved successfully (both new and edited, from ANY source: Add Expense sheet, Smart Entry, edit screen), if the entry has a non-empty `note` and a category, call `learnFromExpense(entry.note, entry.category, entry.subCategory || 'general')`. For an EDIT where the category or sub-category changed, use weight 3. Transfers, debt entries and entries without a note are skipped. This is what makes manual saves teach the engine.
4. Call `bootstrapFromHistory(data.expenses)` once after the app data has loaded.

### 7. Rules
- Everything must work in airplane mode. No `fetch`, no `/api`, no Gemini, no `callAiJson` in these files.
- Do not add npm packages.
- Do not change the Add Expense form UI, Bazar, Debts or Settings.
- Keep it fast: detection for a typical line must take well under 50 ms; cache the dictionary and rebuild only when categories or expenses change.
- Learned data stays on the device and is never logged.

### 8. Acceptance checklist (test with airplane mode ON)
1. `cofi 30` -> note "Coffee", amount 30, "ঠিক করা হয়েছে" badge, suggestions include the tea/coffee or food category.
2. `tomatoes 3kg 340` -> name "Tomatoes 3kg", amount 340 (3kg is the quantity), vegetables/grocery suggestion.
3. `ruti 20 dim 3 ta 36 bkash` -> two items (Ruti 20, Dim 3 ta 36), account bKash.
4. `mobail rechage 100 kal` -> "Mobile Recharge" 100, date yesterday, recharge category.
5. `ricsa 40` and `রিকশা ৪০` -> rickshaw/transport category.
6. A word with no match falls back to Others with a visible choice of other categories; "More" opens the full picker.
7. I pick a different category for a word, save, then type the same word again -> my category is now the first suggestion.
8. I add an expense manually through the normal Add Expense form with a note, then type that note in Smart Entry -> it is suggested in the same category.
9. Missing amount blocks only that row.
10. No network request is made at any point (check in code that no fetch/AI import exists in the 4 new files).
11. `npm run lint` passes.
