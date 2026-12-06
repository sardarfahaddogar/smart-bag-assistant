# Smart Bag Assistant

Personal timetable, bag-check and reminder app (Expo SDK 58 · React Native 0.88 · TypeScript).
**Developed by Fahad Mehmood Dogar**

Features: seven-day college timetable · add / edit / delete classes · Gemini timetable photo scan with an editable
review step · Daily Focus (routine tasks + one-time reminders) · weekday-specific notifications · Light/Dark × Glass/Solid
themes · everything stored on the device.

---

## 1. Run it (Windows / PowerShell)

Requirements: Node.js 20 or newer, an iPhone with **Expo Go** from the App Store (it must support SDK 58 — update it if the app says the project is incompatible).

```powershell
# 1. extract the ZIP, then:
cd .\SmartBagAssistant

# 2. install dependencies (creates node_modules and package-lock.json)
npm install

# 3. (only if npm reports a version mismatch) let Expo pick the exact SDK-58 versions
npx expo install --check

# 4. start. --tunnel works even when the PC and phone are on different networks / Wi-Fi blocks devices
npx expo start --clear --tunnel
```

Scan the QR code with the iPhone camera → it opens in Expo Go. The first start with `--tunnel` may ask to install `@expo/ngrok` — answer yes.
If tunnel is slow or fails, use the same Wi-Fi and run `npx expo start --clear` instead.

Useful checks after installing:

```powershell
npm run typecheck   # TypeScript
npm test            # logic test-suite (181 checks)
npm run doctor      # expo-doctor (needs internet)
```

## 2. Gemini API key

Used for the timetable photo scan and "Add with Gemini" on Daily Focus.

**Recommended:** open the app → **Settings → Gemini**, paste the key from <https://aistudio.google.com/apikey>, tap **Save & verify**.
* The key is stored in the **iOS Keychain** (`expo-secure-store`), never in AsyncStorage, never in the source code, never logged.
* No key prefix is assumed or required.
* **Model:** default `gemini-4-hydrogen`. Change it in the same card (or set `EXPO_PUBLIC_GEMINI_MODEL`) if Google retires/renames it. A 404 error message names the model it tried.
* If an older version of this app stored a key in plain settings, it is moved into the Keychain automatically on first launch.

**Development alternative:** copy `.env.example` to `.env`, put the key in `EXPO_PUBLIC_GEMINI_API_KEY=`, then restart with `npx expo start --clear --tunnel`
(env vars are baked in at bundle time, so `--clear` and a restart are required). `.env` is git-ignored. Do not use this for a build you share with other people — `EXPO_PUBLIC_` values are readable inside the app bundle.

Error messages tell you what is wrong: rejected key (401/400), no permission (403), unknown model (404), quota (429), server problem (5xx), network, timeout. Temporary errors (429/5xx/network/timeout) are retried automatically up to two more times, then you get a **Retry** button. A server error is never reported as "invalid image".

## 3. Using the scanner

Photo library or Camera → picture is compressed to JPEG (quality 0.6), validated (real MIME type detected from the file header, data-URI prefix removed, size-checked) → Gemini → **review screen**:

* every class is editable (subject, day, start/end — `9 AM`, `5:30 PM`, `17:00`, `12:42` all work);
* anything unreadable stays visible in red — nothing is silently turned into 09:00 or Monday;
* untick or delete classes you don't want;
* classes already saved (same day + start + subject) are marked **Already in your timetable** and are never added twice.

## 4. Notifications

* Morning / evening alerts are scheduled **per weekday** with that day's own class list (they are only sent on days that have classes). Evening alerts list *tomorrow's* classes.
* Class reminders: N minutes before each class (5–60, set in Settings).
* iOS keeps at most 64 pending local notifications; the app keeps ≤ 60 and, if you exceed that, drops class reminders first (Settings tells you how many were left out).
* Everything is rescheduled automatically when classes, tasks, reminders or settings change, when permission is granted, and when the app returns to the foreground.
* If notifications are denied, Settings shows a button that opens the iPhone Settings app.
* Expired one-time reminders switch themselves off, stay in the list with an **Expired** badge, and can be edited (pick a new time to re-enable).

## 5. Install on your own iPhone from Windows

You can't build iOS apps on Windows locally. Realistic options:

1. **Expo Go (free, simplest).** What you do in section 1. Limitation: it only works while `npx expo start` is running on your PC, and Expo Go must match SDK 58. Local notifications, camera, photos, Keychain and haptics all work in Expo Go.
2. **Standalone app via EAS Build (cloud Mac build).** Needs a **paid Apple Developer Program** membership ($99/yr) — Apple does not allow a free Apple ID for EAS ad-hoc builds. Steps:
   ```powershell
   npm install -g eas-cli
   eas login                      # free Expo account
   eas init                       # links the project (creates the projectId — do not invent one)
   eas device:create              # opens a link on your iPhone to register its UDID
   eas build -p ios --profile preview
   ```
   EAS asks for your Apple ID and creates the signing certificate/profile itself — **no credentials are stored in this project**. When the build finishes, open the install link on the iPhone.
   The bundle identifier is `com.fahadmehmooddogar.smartbagassistant` (change it in `app.json` if Apple says it's taken).
3. Sideloading tools (AltStore / Sideloadly) need an `.ipa`; getting one still requires EAS (paid account) or a Mac, so they don't remove that requirement.

## 6. What was fixed (summary)

| Area | Root cause → fix |
|---|---|
| **Stuck popup / dead touches** | The old modal stayed mounted until an animation-completion callback ran; if that callback was missed, a full-screen transparent overlay kept swallowing every touch. `GlassModal` is now a plain native `<Modal visible={visible}>` — no animation-callback state, X button + backdrop + Android back all call `onClose`. Time picker is inline (no modal-inside-modal). All loading states reset in `finally`, scan can be cancelled. |
| Gemini | One SDK (`@google/genai`), configurable model, Keychain key, no prefix assumption, classified errors with limited retry, nothing logged. |
| OCR | Strict time/day parsing, editable preview, duplicate detection, MIME sniffing, JPEG compression, no silent defaults. |
| Themes | Four independent combinations, near-black dark background, contrast ≥ 4.5:1 verified for all text pairs, status bar follows theme, persisted. |
| Flash on tab switch | Cross-fading two full-screen panes (each with many BlurViews) exposed the layer beneath. Panes now stay mounted (state kept), only the incoming one fades; the background is mounted once at the root; blur is limited to the tab bar and modals. |
| Layout | `AnimatedPressable` applied `flex`/width to an inner view, so tabs/segments/footers shrink-wrapped. Style now lands on the pressable itself. `react-native-safe-area-context` replaces deprecated `SafeAreaView`; tab bar respects the home indicator. |
| Notifications | Per-weekday triggers (no stale text), 64-limit budget, deterministic ids, serialized sync, permission retry + OS settings, Android channel, tap de-dup keyed by delivery time. |
| Startup / storage | Native splash held until hydration; permission prompt no longer blocks it; writes disabled until a successful load; unreadable data is backed up (`*.backup.<time>`), never overwritten; migrations + validation. |
| Weekend classes | The hidden "5-day" setting is gone: the timetable always shows 7 days. |
| Parsers | `10 pushups` keeps its number, `7pm` works, categories use word boundaries, missing times are reported instead of defaulted, AI failures are not silently swapped for the local parser. |

## 7. Verification status (honest)

Run in the build environment (no device, no internet):

* `tsc --noEmit` → **0 errors**. Two packages that are new in `package.json` (`expo-secure-store`, `react-native-safe-area-context`) were not in the uploaded `node_modules`, so they were checked against minimal type stubs. Run `npm run typecheck` after `npm install` to confirm with the real types.
* `npm test` → **181 / 181 pass.** Covers: AM/PM + 24 h parsing (5 PM, 5:30 PM, 9 AM, 09:15, 17:00, 12:42, invalid inputs), day normalisation (all seven weekdays, abbreviations, ranges, ambiguous rejects), OCR response parsing, draft validation, duplicate detection, base64/MIME handling, Gemini request shape + retry + error classification (mocked SDK), key handling, routine parser, reminder date validation, storage hydration/persistence/corruption/migration (mocked AsyncStorage), notification planning (weekday text, 64 cap, midnight wrap, Android channel), all four themes (background + contrast), and static checks for the freeze/layout/secrets fixes.
* `expo config --type prebuild` evaluates `app.json` (splash plugin with light + dark images, notifications, image-picker) without errors.
* **`npx expo-doctor` was NOT run** — it needs internet and isn't installed in the build environment. Dependency versions were compared against Expo's SDK 58 `bundledNativeModules.json` and all match. Please run `npm run doctor`.
* The Gemini endpoint was **not called** (no network/key here); request construction and error handling are tested against a mock only.

### Still needs a real iPhone (not tested on a device)

* That no popup can get stuck, and every button responds (the cause was removed structurally and verified by code inspection, not on hardware).
* Tab-switch smoothness on an iPhone 11, glass blur look, safe-area spacing, keyboard behaviour in modals.
* Camera / photo-library permission dialogs, picker → scan → preview → save with a real timetable photo and a real key.
* Native splash appearance (light/dark variants), app icon, Keychain save/verify.
* Notification delivery (use *Settings → Send test notification*), tapping a notification opening the summary card.
* Swipe-to-delete gesture feel.

## 8. Project layout

```
App.tsx                     splash gate, tab panes, providers
src/context/AppContext.tsx  data, hydration, persistence, notification sync, theme/nav contexts
src/logic/                  pure, tested logic (time, days, timetable, routine, reminders, notificationPlan, validate, image, ai)
src/services/               storage, secureKey (Keychain), gemini, imageInput, notifications
src/components/             GlassModal, AnimatedPressable, NeonBackground, FloatingTabBar, forms, modals ...
src/screens/                CollegeScreen, DailyFocusScreen, SettingsScreen
assets/                     icon, native splash (light/dark), Android icons, notification icon
scripts/generate-assets.py  optional: regenerates the PNG assets (needs Pillow)
tests/run.js                npm test
```

## 9. Known limitations

* Classes cannot span midnight (end must be after start on the same day).
* Scan quality depends on the photo; always review the preview.
* `gemini-4-hydrogen` is a short-lifecycle model name — change it in Settings if Google retires it.
* Date entry for reminders is typed (`YYYY-MM-DD`, with Today / Tomorrow / In 1 week shortcuts) rather than a calendar popup.
* Android is configured but was not the target; test it separately if you need it.
