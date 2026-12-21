# Smart Entry AI Engine: নতুন প্রম্পট (হোম পেইজ)

AI Studio-তে নিচের "PROMPT" অংশ পুরোটা কপি করে পেস্ট করো।
শর্ত: আগের "REMOVE" প্রম্পট দিয়ে পুরনো Smart entry সরানো থাকতে হবে (হোমে `SmartAddBar` থাকবে না)।

---

## PROMPT

You are updating my existing Capacitor + React + Vite app ("Amar Hisab"). Add a NEW, clean Smart Entry bar to the Home page with an offline-first engine plus an online AI fallback. Apply EXACTLY what is described below. Do not refactor or rename existing code, do not touch unrelated files, and do NOT use or modify the old `SmartAddBar.tsx` / `SmartEntryPanel.tsx`. When finished, make sure `npm run lint` (tsc --noEmit) passes and list the files you changed or created.

### 1. What the user gets
A single text box at the top of the Home page (above `HomeView`). The user types a quick entry in Bengali, English or Banglish, for example:
- `ruti 20 dim 3 ta 36 bkash`
- `bazar 500, rickshaw 40, mobail rechage 100 kal`
- `chicken 280 cash`

The app then:
1. Splits the text into one or more expense items.
2. Corrects spelling mistakes automatically.
3. Puts every item in the right category/sub-category.
4. Shows an editable preview. After the user confirms, it saves.

### 2. Pipeline (strict order)
**Step A: Offline first (no network, instant).**
For each item, in this order:
1. Parse amount, date, and account with the existing `parseAmountAndDate()` and `parseAccount()` from `src/utils/smartEntry.ts`. Account defaults to `data.settings.lastUsedAccount` if it is bkash/bank/cash, else cash. Date defaults to today.
2. Fix spelling with `fixNoteSpelling()` and fuzzy matching: compare each word to the known words (category names bn/en, sub-category names, `NOTE_TYPO_MAP`, the user's own past expense notes) using `levenshtein()`. Accept a correction only when the distance is small relative to word length (distance ≤ 1 for words of 4 to 5 letters, ≤ 2 for 6+ letters). Never auto-correct Bengali-script words or numbers.
3. Find the category in this priority: (a) the user's own learned mapping and history (`learnMapping` store in `src/utils/smartAdd.ts`), (b) `searchTwoLevelCategories()` / `detectSuggestedCategoryFromNote()` from `src/utils/categories.ts`, including custom categories.
4. Give each item a confidence score (0 to 1) and a `source`: `history`, `local`, `ai` or `none`.

**Step B: Decide whether the item is unknown.**
An item is "unknown" when its category confidence is below 0.7, or it falls into `others`, or no word in it matched anything. Known items are NEVER sent online.

**Step C: Online check, only for unknown items.**
- Only run if `hasAnyAiKey()` is true. Call `callAiJson(prompt, schema)` from `src/utils/aiClient.ts` (it already calls Gemini directly with the user's key; never call any `/api` route in the installed app). Send ONE request for all unknown items together, not one per item.
- The prompt must give the model: the raw item text, the full list of existing parent/sub-category ids with their bn/en names, and the instructions: (1) fix spelling/typos, (2) work out what the item really is (Bangladesh context: local foods, brands, services, bKash/mobile recharge, rickshaw/CNG fares, etc.), (3) choose the best EXISTING parent and sub-category id, (4) only if nothing fits, propose a NEW sub-category under the best parent with `newNameBn`, `newNameEn` and one emoji, (5) return a clean `note` (corrected name, short), (6) return `confidence`.
- Use a JSON response schema. Return one result per input item with: `key`, `note`, `parentId`, `subId` (empty string if new), `isNew`, `newNameBn`, `newNameEn`, `newEmoji`, `confidence`. Never let the model change the amount, date, or account.
- Validate the response: reject any `parentId`/`subId` that does not exist (unless `isNew` is true); on invalid data keep the offline result.
- If the request fails or there is no key, keep the offline result and show a small, non-error hint: "Add an AI key in Settings to improve detection" / "সেটিংসে AI কী যোগ করলে ডিটেকশন আরও ভালো হবে". Show a small key icon button in the bar that opens the existing `AiKeySheet`.

**Step D: Learn.**
After a confirmed save, call `learnMapping(note, parentId, subId)` for each item so the same word is recognised offline next time (that makes online calls rarer over time).

### 3. Files to create
- `src/utils/smartEngine.ts`: all engine logic above, exported as `runSmartEngine(text, ctx, opts)` returning `{ items: SmartItem[], usedAi: boolean, aiSkippedReason?: 'no-key' | 'error' | 'offline' }`. Pure TypeScript, no React. Reuse the `SmartAddItem` shape from `src/utils/smartAdd.ts` (add `corrected?: boolean` and `originalText?: string` in your own type).
- `src/components/SmartEntryBar.tsx`: the Home UI (text box + send button + key button + preview card list).

### 4. UI behaviour (SmartEntryBar)
- Compact one-line input with a sparkle icon, placeholder: "লিখুন: চাল ৬০০, রিকশা ৪০..." / "Type: rice 600, rickshaw 40...". Send button, Enter also submits. Support light and dark mode and the existing Tailwind style of the app (pink `#E2136E` accent, rounded-[18px] cards). Bengali + English labels via the existing `lang`.
- Show offline result instantly. While online check runs for unknown items, show a small spinner on only those rows ("AI যাচাই করছে..."), then update them in place.
- Each preview row shows: corrected note, amount, category (parent › sub with emoji), account, date. Rows whose spelling was corrected show a small "ঠিক করা হয়েছে" badge with the original text. Rows with a NEW sub-category show a "নতুন" badge.
- Every field in a row is editable: amount, note, category (use the existing `CategoryPicker`), account, date. Each row has a remove (X) button.
- Buttons: "সব যোগ করুন" (save all) and "বাতিল". Disable while saving; prevent double-tap duplicates.
- On save, for each item with `isNew` create the sub-category first with the existing `onCreateCustomCategory` handler (same way the old bar did), then save with `onSave`. Show a short toast via `onNotify`, then clear the box.
- If an amount cannot be found for an item, mark that row with a warning and block saving until the user types the amount.
- Respect the offline state with `useOnlineStatus`: when offline, skip Step C silently (no error), result is offline only.

### 5. Home wiring (src/App.tsx)
Add `import { SmartEntryBar } from './components/SmartEntryBar';` and, inside `{activeTab === 'home' && ( <> ... </> )}`, insert as the FIRST child before `<HomeView`:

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
  onCreateCustomCategory={handleCreateCustomCategory}
  onSave={(entry, editId, options) => handleSaveExpense(entry, editId, options)}
  onNotify={notify}
/>
```

### 6. Rules and limits
- The key is stored only on the device and never shown in full, never put in backups, reports or logs. Do not change `aiClient.ts` or `AiKeySheet.tsx`.
- The installed app must NEVER call any `/api` route. Server route only on dev server or when `VITE_API_BASE` is set (already handled inside `callAiJson`).
- Do not send the user's full expense history to the AI. Send only the unknown item texts and the category id/name list.
- Do not add new npm packages.
- Everything the engine needs for known items must work with airplane mode on.
- Do not touch the Add Expense sheet, Bazar, Debts or Settings screens.

### 7. Acceptance checklist
1. Airplane mode: `ruti 20 dim 3 ta 36 bkash` becomes two rows with corrected names and correct categories, no error shown.
2. A misspelled known word (e.g. `mobail rechage`) is auto-corrected to "Mobile Recharge" and filed under the right category.
3. An unknown item (e.g. a local brand or rare food) with a key set: row shows a spinner, then gets a corrected name and a category; if no category fits, a new sub-category is proposed and created on save.
4. No key: offline result plus the hint "Add an AI key in Settings to improve detection"; nothing breaks.
5. Known items never trigger a network call (verify in code: only unknown items are collected for Step C).
6. Saving the same word again later is recognised offline (learned mapping).
7. Missing amount blocks saving for that row only.
8. `npm run lint` passes.
