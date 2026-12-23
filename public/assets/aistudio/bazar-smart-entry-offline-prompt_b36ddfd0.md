# বাজার লিস্টে অফলাইন Smart Entry (বানান ঠিক + শেখা)

AI Studio-তে নিচের "PROMPT" অংশ পুরোটা পেস্ট করো।

---

## PROMPT

You are updating my existing Capacitor + React + Vite app ("Amar Hisab"). Upgrade the Smart Add of the Bazar (market) list into a fully OFFLINE engine with typo correction, quantity/unit/price detection, nearest-item suggestions, and learning. NO AI, NO network, NO API key in this flow. Apply EXACTLY what is below. Do not refactor or rename existing code, do not touch unrelated files, and do NOT edit `aiClient.ts`, `AiKeySheet.tsx` or the Settings AI-key section. Do NOT change any emoji value in `categories.ts` / `emoji.ts`. When done, make sure `npm run lint` (tsc --noEmit) passes and list the files changed or created.

### 1. What the user gets
In the Bazar tab's smart add box (currently handled by `BazarSearchAndAdd.tsx` -> `smartParseBazar` -> `BazarSmartAddCard`), I type in Bengali, English or Banglish, e.g.:
- `aloo 2 kg 80`
- `piyaz 1 kg, tometo 500 gm, dim 1 dozen`
- `আধা কেজি চিনি, তেল ১ লিটার ২০০ টাকা Khan Store`
- `kacha morich 250 gm`

The app detects each item name, quantity, unit and price (and shop name if written), corrects spelling mistakes to the correct catalog name, shows the nearest catalog items as suggestions, and lets me confirm and add. It learns from what I add (smart or manual) so next time the same words go to the same item.

### 2. Files
Create:
- `src/utils/bazarOffline.ts`: the engine (pure TypeScript, no React).
- `src/utils/bazarLearn.ts`: the learning store.
Edit:
- `src/components/BazarSearchAndAdd.tsx`: replace the `smartParseBazar(...)` call (around line 773) with the new engine and remove its AI/usedAi/aiError/AI-key UI from this flow.
- `src/components/BazarSmartAddCard.tsx`: add the suggestion chips and the "corrected" badge (section 5).
- `src/App.tsx`: call the learning function inside `handleAddBazarItem` (section 6).
Do not delete `bazarSmartAdd.ts` or `bazarSmartParser.ts`; reuse them.

### 3. Engine: `bazarOffline.ts`
Export `detectBazarItems(text, opts): BazarSmartItem[]`, where `opts` = `{ catalog, bazarItemMeta, activeList, lang, history }` and the result keeps the existing `BazarSmartItem` shape from `bazarSmartAdd.ts` (add optional fields: `corrected?: boolean`, `originalText?: string`, `suggestions?: BazarSuggestion[]`, `confidence?: number`).

**3.1 Split and parse.** Call the existing `parseBazarLocal(text, opts)` to get lines with `qty`, `unit`, `price`, `shopName` and the raw `nameText` (it already handles Bengali digits, "আধা/দেড়/আড়াই", units kg/g/l/ml/pcs/hali/dozen/packet/bundle, taka words, and shop names). Do not rewrite this part. Then replace its name matching with the fuzzy matcher below.

**3.2 Fuzzy name matching (the core).** Build a dictionary once (cache; rebuild only when the catalog, bazarItemMeta or learned store changes) from:
1. Every catalog L3 item: `nameBn`, `nameEn` and all `aliases` (built-in + my custom nodes via `resolveBazarCatalog`).
2. Names of items in my past/active bazar list and `bazarItemMeta` keys.
3. The learned store (section 4).
4. A small seed map of common Banglish/misspelled spellings that you add inside `bazarOffline.ts` for the items already in `BUILTIN_L3` (for example aloo/alu/aalu -> potato, piyaj/peyaj/piaz/piyaz -> onion, morich/morich -> chilli, rosun, ada, tel, chini, noon/lobon, chal, dal, atta/ata, murgi, mach, dim, doodh/dudh, tometo/tomato, begun, kodu, lau, shosha, etc.). IMPORTANT: map only to ids that really exist in `BUILTIN_L3`; verify each id at module load in development and skip (never crash on) any that do not exist.

Match the name text of every line against the dictionary with a combined score:
- Normalize: lowercase, trim, collapse repeated letters ("aluuu" -> "alu"), remove punctuation, Bengali digits -> English digits, strip the unit/number words.
- Exact match = 1.0. Prefix (typed word >= 3 letters) = 0.85.
- Damerau-Levenshtein similarity (adjacent swap counts as 1 edit): allowed edits 1 for length 3 to 4, 2 for length 5 to 7, 3 for length 8+.
- Phonetic key for Banglish/English: lowercase; ph->f; c before e/i/y -> s, otherwise c/q/ck -> k; z->j; w->v; x->ks; collapse doubled letters; drop vowels except the first letter; equal keys = 0.8.
- Multi-word names: score the whole phrase and each word; take the best.
- Accept the match only when the score is at least 0.7. Never correct pure numbers, and never auto-correct Bengali-script words (still match them exactly against bn names).
- When accepted: set `catalogId`, `l1Id`, `l2Id`, `nameBn`, `nameEn`, `name` (in the current language) to the catalog item's canonical names, set `corrected = true` and `originalText` if the spelling changed, and if the user gave no unit use the catalog `defaultUnit` (or my `bazarItemMeta.lastUnit` and `lastQty` when present).
- If nothing reaches 0.7: keep the typed name (Title Case), mark `isNew = true`, put it under the best-guess `l1Id/l2Id` from the top suggestion or `others/other_general`, and still return the top 3 nearest suggestions.

**3.3 Suggestions.** Return `suggestions: { catalogId, l1Id, l2Id, nameBn, nameEn, defaultUnit, score }[]` (top 3, no duplicates). Rank by: learned mapping (highest weight), then match score, then my buy frequency (`buyCount`), then recency (`lastBoughtAt`). The best is preselected.

**3.4 Duplicates.** Keep the existing `isDuplicate` detection against the active list.

### 4. Learning: `bazarLearn.ts`
Stored on the device only, localStorage key `hisab_bazar_learn_v1` (try/catch around all storage). Structure:
- `words[normalizedText] = { catalogId?, l1Id, l2Id, nameBn, nameEn, unit?, count, lastUsed }` (also store custom items by their typed name so the second time they are recognised).
- `aliases[typedWord] = canonicalWord`.
Exports: `learnBazarItem(typedText, item, weight = 1)`, `lookupBazarLearned(text)`, `bootstrapBazarLearn(bazarItemMeta, bazarList)`, `clearBazarLearned()`.
Rules:
- Weights: a normal add = +1; when I CHANGE the preselected suggestion in the preview = +3; a newer choice should win over very old ones (halve the old count when a different item is chosen for the same text).
- Cap at 1500 entries (drop the least recently used).
- `bootstrapBazarLearn` runs once (flag `hisab_bazar_learn_bootstrapped`) after data loads and learns from existing `bazarItemMeta` and the current list, without overwriting stronger entries.

### 5. UI changes (keep the current look and the existing editable row fields)
In `BazarSmartAddCard.tsx` for each row:
- If `corrected`, show a small badge "ঠিক করা হয়েছে" / "Corrected" with the original text in small grey.
- Show the top 3 suggestions as chips (name in current language + default unit). The selected one is highlighted. Tapping another chip swaps `catalogId, l1Id, l2Id, name, nameBn, nameEn` and (only if I did not type a unit) the unit, and marks the row as "user-changed" so it gets +3 when learned. Add a "More / আরও" chip that opens the existing catalog search so I can pick any item.
- If `isNew`, show a small "নতুন" badge.
- If an emoji/icon is shown for the row, derive it at render time from the selected item's categories with the existing helper functions; never store an emoji in row state.
In `BazarSearchAndAdd.tsx`: while typing, run `detectBazarItems` after a 150 ms debounce and show the result instantly (no spinner, no AI text, no key hint, no `usedAi`, no `aiError`). Works in airplane mode.

### 6. Learning from every add
In `src/App.tsx` inside `handleAddBazarItem`, after the item is created call `learnBazarItem(item.nameBn || item.name, item)` and also with `item.nameEn` when present (weight 1; weight 3 when the add came from a changed suggestion). This covers items added manually via the normal Bazar add screens as well as Smart Add. Call `bootstrapBazarLearn(data.bazarItemMeta, data.bazarList)` once after data loads.
When the saved item's name differs from the typed word and the new name exists in the dictionary, also call the alias learner so the same typo is fixed instantly next time.

### 7. Rules
- 100% offline: no `fetch`, no `callAiJson`, no `/api`, no Gemini imports in `bazarOffline.ts`, `bazarLearn.ts` or the Bazar smart add flow.
- No new npm packages. Do not change other Bazar screens, Expenses, Debts or Settings.
- Speed: detection for a typical line under 50 ms.
- Learned data is never logged or exported to any server.

### 8. Acceptance checklist (airplane mode ON)
1. `aloo 2 kg 80` -> Potato, 2 kg, price 80, badge "Corrected" (original "aloo").
2. `piyaz 1 kg, tometo 500 gm, dim 1 dozen` -> Onion 1 kg, Tomato 500 g, Egg 1 dozen.
3. `আধা কেজি চিনি` -> Sugar 0.5 kg. `তেল ১ লিটার ২০০ টাকা Khan Store` -> Oil 1 l, price 200, shop Khan Store.
4. `kacha morich 250 gm` -> Green chilli 250 g.
5. Only a name typed (e.g. `chini`) with no unit -> uses the catalog default unit, or my last used unit/qty.
6. A completely unknown word (e.g. a rare local item) -> kept as typed, marked "New", with 3 nearest suggestions to choose from.
7. I change the suggestion for a word once, add it, then type that word again -> my choice is now first.
8. I add an item manually through the normal Bazar add screen, then type that name in Smart Add -> recognised at once.
9. No network request anywhere in this flow, and no AI text or key hint shows.
10. `npm run lint` passes.
