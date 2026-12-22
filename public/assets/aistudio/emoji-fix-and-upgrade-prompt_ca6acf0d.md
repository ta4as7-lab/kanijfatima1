# Smart Entry ইমোজি ফিক্স

AI Studio-তে নিচের "PROMPT" অংশ পুরোটা পেস্ট করো (অফলাইন Smart Entry প্রম্পট চালানোর পরে)।
এতে কোনো ক্যাটাগরির ইমোজি বদলানো হয় না। শুধু Smart Entry-র ভুল ইমোজি ঠিক হয়।

---

## PROMPT

You are updating my existing Capacitor + React + Vite app ("Amar Hisab"). Fix wrong emojis in Smart Entry. Apply EXACTLY what is below. Do not refactor or rename existing code and do not touch unrelated files. Do NOT change any category or sub-category emoji values in `src/utils/categories.ts` or `src/utils/emoji.ts`. Do NOT edit `aiClient.ts` or `AiKeySheet.tsx`. When done, make sure `npm run lint` (tsc --noEmit) passes and list the files changed.

### Problem
In Smart Entry, when I pick a category such as Groceries, the emoji still shows the box 📦 (the fallback of Others). The row keeps a fixed emoji instead of deriving it from the category that is currently selected.

### Fix
Files: `src/components/SmartEntryBar.tsx` (and `src/utils/offlineDetect.ts` if it stores an emoji).
1. Remove any stored `emoji` field from the detected item / row state. Never save or cache an emoji.
2. Everywhere the bar shows an emoji (suggestion chips, selected category box, preview row), compute it at render time with the existing `getTwoLevelCategoryEmoji(parentId, subId, customCategories, errandCategories, customParents, categoryOverrides)` from `src/utils/emoji.ts`, the same function the rest of the app uses. Pass the item's CURRENT `parentId` and `subId`.
3. When I change the category (tapping a chip, or choosing in `CategoryPicker`), update `parentId` AND `subId` together in one state update so the emoji re-computes immediately. If `CategoryPicker` returns only a parent, set `subId = 'general'`.
4. Show 📦 only when the selected category really is `others` (or the lookup truly fails).
5. After saving, the expense must show the same emoji in Home "Recent transactions" and the Expenses list as in the preview. Make sure the saved entry has the same `category` and `subCategory` ids as the preview.

### Acceptance checklist
1. Type `tomatoes 3kg 340`, choose Groceries -> the box and chip show 🛒, not 📦.
2. Change the category in the preview to Tea & Coffee -> emoji changes to ☕ at once.
3. Save, then check Home "Recent transactions" and the Expenses list -> same emoji as the preview.
4. No emoji value in `categories.ts` / `emoji.ts` has changed.
5. `npm run lint` passes.
