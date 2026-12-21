# Smart Entry: রিমুভ + পরে আবার এড করার প্রম্পট

ব্যবহার: **PROMPT 1** এখন AI Studio-তে পেস্ট করো (হোম পেইজের Smart entry/AI ডিটেকশন বার + Add Expense-এর Smart entry দুটোই সরবে)।
পরে ফিরিয়ে আনতে চাইলে **PROMPT 2** পেস্ট করো।

ফাইলগুলো (`SmartAddBar.tsx`, `SmartEntryPanel.tsx`, `AiKeySheet.tsx`, `aiClient.ts`) ডিলিট হবে না, শুধু UI থেকে খুলে নেওয়া হবে। তাই পরে ফিরিয়ে আনা সহজ। Settings-এর "AI key" অংশ থাকবে।

---

## PROMPT 1 — REMOVE

You are updating my existing Capacitor + React + Vite app ("Amar Hisab"). Apply EXACTLY the changes below, nothing else. Do not refactor, rename, or touch unrelated files. Do NOT delete any files. After applying, make sure `npm run lint` (tsc --noEmit) passes and list the files you changed.

### Goal
Hide the Smart entry / AI detection UI in two places only: (1) the Home page, (2) the Add Expense sheet. Keep the source files and all other features intact so it can be re-added later.

### Change 1: src/App.tsx (Home page)
- Remove the line `import { SmartAddBar } from './components/SmartAddBar';`
- Inside `{activeTab === 'home' && ( <> ... </> )}`, delete the entire `<SmartAddBar ... />` element (from `<SmartAddBar` through its closing `/>`, including all props). Keep `<HomeView ... />` and everything else in that fragment exactly as is.
- Do NOT remove handlers such as `handleSaveExpense`, `handleAddBazarItem`, `handleAddFriend`, `handleSaveDebtTransaction`, `handleCreateCustomCategory`; other parts of the app still use them. Remove one only if `npm run lint` fails because of it.

### Change 2: src/components/QuickExpenseSheet.tsx (Add Expense)
- Remove the line `import { SmartEntryPanel } from './SmartEntryPanel';`
- Delete the whole block:
  `{!initialEntry && ( <SmartEntryPanel ... onActiveChange={setSmartActive} /> )}`
- Remove the state `const [smartActive, setSmartActive] = useState(false);`
- On the form, change
  `<form onSubmit={handleSubmit} className={`space-y-4 ${smartActive ? 'hidden' : ''}`}>`
  to
  `<form onSubmit={handleSubmit} className="space-y-4">`
- Leave all other props/state of this component untouched (even if some are now unused), unless lint fails.

### Must stay unchanged
- Settings → "AI key" section, `AiKeySheet`, "Test AI connection", `src/utils/aiClient.ts`, `src/hooks/useAiKey.ts`.
- `SmartTextBox` in Debts / Loans screens, Bazar smart add (`BazarSmartAddBar`).
- The manual Add Expense form (amount, category, account, note, date, etc.) must work exactly as before.

### Check
- Home page shows no Smart entry bar; the Month/summary cards start at the top.
- Add Expense sheet opens directly to the manual form with no Smart entry box.
- `npm run lint` passes.

---

## PROMPT 2 — RE-ADD (পরে ব্যবহার করার জন্য)

You are updating my existing Capacitor + React + Vite app ("Amar Hisab"). Apply EXACTLY the changes below, nothing else. Do not refactor, rename, or touch unrelated files. After applying, make sure `npm run lint` (tsc --noEmit) passes and list the files you changed.

### Goal
Restore the Smart entry (AI detection) UI on the Home page and in the Add Expense sheet. The component files already exist (`src/components/SmartAddBar.tsx`, `src/components/SmartEntryPanel.tsx`); only re-wire them. If either file is missing, stop and tell me instead of recreating it.

### Change 1: src/App.tsx
- Add back: `import { SmartAddBar } from './components/SmartAddBar';`
- In `{activeTab === 'home' && ( <> ... </> )}`, insert this as the FIRST child, directly before `<HomeView`:

```tsx
<SmartAddBar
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
  friends={data.friends}
  bazarCatalog={resolveBazarCatalog(data.bazarCustomNodes, true)}
  bazarItemMeta={data.bazarItemMeta}
  bazarActiveList={data.bazarList}
  onCreateCustomCategory={handleCreateCustomCategory}
  onSave={(entry, editId, options) =>
    handleSaveExpense(entry, editId, options)
  }
  onAddBazarItem={handleAddBazarItem}
  onAddFriend={handleAddFriend}
  onSaveDebtTransaction={handleSaveDebtTransaction}
  onNotify={notify}
/>
```

### Change 2: src/components/QuickExpenseSheet.tsx
- Add back: `import { SmartEntryPanel } from './SmartEntryPanel';`
- Add back the state (next to the other useState lines): `const [smartActive, setSmartActive] = useState(false);`
- Directly above `<form onSubmit={handleSubmit} ...>` (inside the non-split/`else` fragment, right after the header row with the title and close button), insert:

```tsx
{!initialEntry && (
  <SmartEntryPanel
    lang={lang}
    defaultAccount={defaultAccount}
    balances={balances}
    expenses={recentExpenses}
    customCategories={customCategories}
    customParentCategories={customParentCategories}
    categoryOverrides={categoryOverrides}
    hiddenCategoryIds={hiddenCategoryIds}
    categoryOrder={categoryOrder}
    recentCategoryIds={recentCategoryIds}
    lastSubByParent={lastSubByParent}
    onCreateCustomCategory={onCreateCustomCategory}
    onSaveOne={(entry) => onSave(entry)}
    onSaved={() => onClose()}
    onActiveChange={setSmartActive}
  />
)}
```

- Change the form tag to:
  `<form onSubmit={handleSubmit} className={`space-y-4 ${smartActive ? 'hidden' : ''}`}>`

### Must stay unchanged
- Settings AI key section, `AiKeySheet`, `aiClient.ts`, `useAiKey.ts`.
- The installed app must NEVER call any `/api` route (only direct Gemini with the user's key; the server route is allowed only on the dev server or when `VITE_API_BASE` is set). If no key is set, show the offline detection result with the hint "Add an AI key in Settings to improve detection".

### Check
- Home page shows the Smart entry bar again, with the key icon.
- Add Expense sheet shows the Smart entry box above the manual form (not when editing an existing entry).
- `npm run lint` passes.
