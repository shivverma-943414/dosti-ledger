# Dosti Ledger – Hisab Barabar (Final PWA Edition)

A complete, mobile-first, installable **Progressive Web App (PWA)** for sharing expenses among friends — built with **HTML5, CSS3, Vanilla JavaScript, Browser LocalStorage, and a GitHub Pages subfolder-safe Service Worker**.

Zero servers. Zero Firebase/Supabase. Zero login. Works 100% offline.

---

## Features Included

- **Custom Members:** Add, edit (rename across the entire ledger), and delete unused members with zero hardcoded names.
- **Expenses & Repayments:** Add, edit, and delete shared expenses and settlement repayments with exact **integer paise arithmetic**.
- **Flexible Splitting:** Equal, Percentage (Largest Remainder Method), and Custom (₹) splits with live balance validation.
- **WHO PAYS WHOM?:** Prominent Red & Green balance system showing who needs to pay (red), who should receive (green), minimum settlement arrows, **Pending / Settled** status badges, **Mark as Paid**, and **Partial** repayments.
- **Share Hisab (Share & Export):**
  - **WhatsApp Sharing:** Formatted emoji report with date/time, members, totals, contributions, pending amounts, and settled transactions (`navigator.share` + `wa.me` fallback + Copy Text).
  - **PDF Export:** Offline pure-JS multi-page PDF 1.4 report.
  - **CSV Export:** RFC-4180 CSV with UTF-8 BOM for Excel & Google Sheets.
  - **JSON Backup & Restore:** Full validated export/import with confirmation before replacing existing data.
- **Analytics & History:** Search, multi-filter history, SVG category donut chart, monthly trend bar chart, and Indian Rupee (`en-IN`) formatting.
- **Installable Mobile App (PWA):** Branded fintech icons, `manifest.json`, offline Service Worker caching, install button, smooth update banner, dark/light themes, and mobile safe-area spacing.

---

## Final Project Structure

```text
dosti-ledger/
├── index.html          # App shell, views, modals, PWA meta tags & icons
├── styles.css          # Mobile-first fintech UI, dark/light themes, safe-area polish
├── storage.js          # LocalStorage persistence (key: dosti_ledger_v1_data)
├── calculations.js     # Exact integer-paise math & debt simplification engine
├── exports.js          # WhatsApp report, CSV, and offline PDF 1.4 generator
├── app.js              # UI controller, events, PWA install & service worker update
├── manifest.json       # Subfolder-safe PWA manifest (start_url: "./")
├── service-worker.js   # Offline app-shell caching (never caches user data)
├── favicon.ico         # Multi-resolution favicon (16x16, 32x32, 48x48)
├── icons/
│   ├── icon-192.png
│   ├── icon-512.png
│   ├── apple-touch-icon.png
│   ├── favicon-32.png
│   └── favicon-16.png
└── README.md
```

---

## 1. How to Extract the ZIP

- **Windows:** Right-click `dosti-ledger-final-pwa.zip` → **Extract All…** → **Extract**.
- **Mac:** Double-click `dosti-ledger-final-pwa.zip` to extract the `dosti-ledger` folder.
- **Android / iPhone:** Tap the downloaded ZIP in your Files app → **Extract**.

---

## 2. How to Upload to GitHub (Important: Keep the `icons/` Folder!)

1. Sign in to **github.com** and create (or open) a **Public** repository named `dosti-ledger`.
2. Click **Add file → Upload files**.
3. Open your extracted `dosti-ledger` folder and **drag everything inside it** — including the **`icons` folder** — into GitHub's upload box.
   - *Tip:* Make sure GitHub shows `icons/icon-192.png`, `icons/icon-512.png`, etc. in the file list before committing.
4. Click **Commit changes**.

---

## 3. How to Enable GitHub Pages

1. Go to your repository's **Settings → Pages**.
2. Under **Build and deployment → Source**, pick **Deploy from a branch**.
3. Select Branch **`main`** and Folder **`/ (root)`**, then click **Save**.
4. Wait ~1–2 minutes and refresh. Your live HTTPS URL will be:
   `https://<your-username>.github.io/dosti-ledger/`

---

## 4. How to Install the PWA on Android (and iPhone)

- **Android (Chrome / Edge / Brave):**
  1. Open `https://<your-username>.github.io/dosti-ledger/` in Chrome.
  2. Tap the **Install** chip in the top header (or open **Settings → Install Dosti Ledger**), **or** tap Chrome's **⋮ menu → Install app / Add to Home screen**.
  3. Confirm **Install**. Dosti Ledger now launches full-screen from your home screen with its custom navy ₹ icon!
- **iPhone (Safari):**
  1. Open the URL in Safari.
  2. Tap the **Share** button → **Add to Home Screen** → **Add**.

> **Data Safety:** Installing the PWA does **not** erase existing browser data when installed from the same GitHub Pages URL.

---

## 5. How to Update the Application Without Losing Data

1. **Always export a safety backup first:** Open the app → **Export JSON** (on Dashboard or Settings).
2. Upload the updated files to the **exact same GitHub repository** (keeping the same URL and `dosti_ledger_v1_data` LocalStorage key).
3. If you change static files later, bump `CACHE_VERSION` inside `service-worker.js` (for example from `'dosti-ledger-pwa-v1'` to `'dosti-ledger-pwa-v2'`).
4. When users reopen the app, an **"Update"** banner appears at the top — tapping **Update** refreshes cleanly while keeping all expenses, members, and settlements intact.

---

## 6. How to Back Up and Restore Expense Data

- **Backup:** Tap **Export JSON** on the Dashboard (Share & Export card) or in Settings to download `dosti-ledger-backup-YYYY-MM-DD.json`. Save a copy to Google Drive, WhatsApp (Message Yourself), or device storage.
- **Restore:** Tap **Import JSON**, choose your saved `.json` file, review the confirmation summary (member count & transaction count), and confirm. Existing data is never overwritten without confirmation.
- **Important:** All records live strictly inside your browser's `localStorage` on this phone. Clearing browser site data or switching phones deletes local records unless you restore from a JSON backup.

---

## 7. Troubleshooting Installation & Offline Issues

- **"Install" button doesn't appear:**
  - Confirm you are visiting via **`https://`** on GitHub Pages (browsers disable Service Workers and install prompts on `file://` URLs).
  - Wait 5–10 seconds after first load so `service-worker.js` finishes installing, then refresh once.
- **Icons show as broken or blank:**
  - Check that the `icons/` folder exists directly beside `index.html` in your GitHub repo with exact lowercase filenames (`icon-192.png`, `icon-512.png`, `apple-touch-icon.png`, `favicon-32.png`, `favicon-16.png`).
- **App doesn't open offline:**
  - Visit the site **once while online** so the Service Worker caches the app shell, wait a few seconds, then test in Airplane mode.
- **Old version keeps showing after an update:**
  - Close all open tabs of Dosti Ledger and reopen, or tap the **Update** banner. Bump `CACHE_VERSION` in `service-worker.js` when publishing new code.
  - **Do NOT click "Clear site data"** without exporting a JSON backup first, because clearing site data erases `localStorage` expenses!
