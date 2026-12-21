You are updating my existing Capacitor + React + Vite app "Amar Hisab". Apply only the changes below. Do not refactor, rename or touch unrelated code.

## Bug
Smart Entry shows "AI check failed: AI service is unavailable in this app". The app only calls the server route `/api/ai/json` (src/utils/aiClient.ts). The installed APK has no server when VITE_API_BASE is empty, so AI can never work there.

## Fix: let the user add their own Gemini API key and call Gemini directly

### 1. src/utils/aiClient.ts
- Add `getUserGeminiKey()`, `setUserGeminiKey(key)` and `removeUserGeminiKey()`. Store the key only on this device in localStorage under `hisab_user_gemini_key`, with try/catch.
- In `callAiJson`, if a user key exists, call
  `POST https://generativelanguage.googleapis.com/v1beta/models/{getGeminiModel()}:generateContent`
  with headers `Content-Type: application/json` and `x-goog-api-key: <key>`, and body
  `{ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json", responseSchema: schema, maxOutputTokens } }`.
  Omit `responseSchema` if the schema is an OBJECT with no properties. Read the reply text from `candidates[0].content.parts[].text`.
- Keep the same return shape, timeout handling and error classification. Add `'direct'` to `AiConnectionPath`.
- If there is no user key, keep the current server behaviour.
- `hasAnyAiKey()` must return true when a user key exists OR the server route is allowed.
- `testAiConnection()` must report the path actually used.

### 2. src/components/SettingsModal.tsx
Next to the existing "Test AI connection" button, add an "AI key / AI কী" field: password input with show/hide, Save and Remove buttons. When a key is saved, show only its last 4 characters. Helper text (bn/en): "Get a free key at aistudio.google.com/apikey. The key stays on this phone."

### 3. src/components/SmartEntryBar.tsx and src/utils/smartEngine.ts
When there is no user key and the server is unavailable, do not show a red "AI check failed" error or a Retry button. Show the offline result with a small neutral hint: "Add an AI key in Settings to improve detection" / "আরও ভালো শনাক্তের জন্য সেটিংসে AI কী যোগ করুন".

### Rules
- Never hardcode any API key. Never put the user's key in source code, backup/export files, reports or console logs.
- Offline detection, manual entry, Bazar smart add and PDF reports must keep working as before.
- Run `npm run lint` and fix any errors. Then list the files you changed.
