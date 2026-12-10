<div align="center">

# 💚 Splitly

### **Split freely. Live freely.**

**A 100% Free, India-Ready, Real-Time Group Expense Tracker (Web + Android APK)**

[![1st Prize — INVICTUS 2026-27](https://img.shields.io/badge/🏆_1st_Prize-INVICTUS_2026--27_Reverse_Engineering-10B981?style=for-the-badge)](https://splitlyy.pages.dev)
[![Live Demo](https://img.shields.io/badge/Live_Web_App-splitlyy.pages.dev-F38020?style=for-the-badge&logo=cloudflarepages&logoColor=white)](https://splitlyy.pages.dev)
[![Platform](https://img.shields.io/badge/Platform-Web_%2B_Android_APK-161D1A?style=for-the-badge&logo=android&logoColor=10B981)](#android-apk-build)
[![Tests](https://img.shields.io/badge/Unit_Tests-11%2F11_Passing-10B981?style=for-the-badge&logo=vitest&logoColor=white)](#testing--money-correctness)

</div>

---

## 🏆 Built & Won 1st Prize at INVICTUS 2026-27

**Splitly** was reverse-engineered, designed, built, and deployed from scratch during the **National Level Technical Fest — INVICTUS 2026-27 (Reverse Engineering)** organized by the Department of Computer Science & Engineering, **BLDEA's V. P. Dr. P. G. Halakatti College of Engineering & Technology, Vijayapur** on **9th December 2026**, winning **1st Prize**.

> **Author:** Rajshekar Amarappagol — A. S. Patil College of Commerce, Vijayapur

---

## 💡 Why Splitly? (Reverse-Engineered Pain Points Solved)

| Feature | Traditional Expense Apps (e.g. Splitwise) | 💚 Splitly |
| :--- | :--- | :--- |
| **Daily Expense Cap & Paywalls** | Limited free expenses/day, Pro subscription, 30-day Trip Pass | **100% Free Forever** — zero caps, zero paywalls |
| **Custom Percentage Splits** | Rigid 50/50 defaults, manual math errors | **Live Auto-Balancing `%` Sliders** (always sums cleanly to 100%) |
| **Split Modes** | Itemization & defaults locked behind Pro | **All 5 Modes Free:** Equal, Percentage, Exact, Shares, Itemized (qty, discount, tax, service charge) |
| **Real-Time Multi-Phone Sync** | Account/email invite friction | **6-Character Invite Code** (1-tap Copy & WhatsApp Invite → instant live Firebase sync) |
| **India Payments (UPI)** | No native UPI QR flow | **Scannable UPI QR + `upi://pay` Deep Link** with prefilled amount & duplicate-payment protection |
| **Group Coordination** | Separate WhatsApp group required | **Built-in Group Chat, Live Voting Polls & Emoji Reactions** |
| **Analytics & Visuals** | Charts locked behind Pro | **Circular Category Donut + Horizontal Progress Bars**, Paid vs. Share dual-bar chart & Budget Alerts |
| **Receipt Scanning (OCR) & FX** | Paid Pro features | **Free Local OCR (`Tesseract.js`)** + **Free Live Multi-Currency FX** (`INR/USD/EUR/GBP/AED`) |

---

## ✨ Key Features

### 💸 Core Expense & Split Engine
- **5 Free Split Modes:** Equal, **Auto-Balancing Percentage**, Exact Amount, Shares, and **Itemized Bills** (quantities, discounts, tax, service charge, tip).
- **Exact Integer-Paise Math:** All money math runs in integer paise using the **Largest-Remainder Method** so odd splits (3-way, 5-way, 7-way) never lose ₹0.01.
- **Quick-Add Natural Language Entry:** Type `"Dinner 1200 with Rahul and Priya, I paid"` to auto-fill title, amount, payer, and participants completely offline.
- **Multi-Currency Live FX:** Automatic INR/USD/EUR/GBP/AED conversion via free no-key API with cached fallback and historical exchange-rate preservation.
- **Receipt Photo & On-Device OCR:** Attach compressed receipt images or run client-side OCR via `Tesseract.js` with an editable review flow.
- **Expense Edit, Lock & 1-Tap Undo Delete:** Lock finalized expenses against accidental edits or soft-delete with instant Undo toast.

### 🤝 Real-Time Collaboration & India-First Settlements
- **Live Shared Groups via 6-Character Invite Code:** Create a group → share the 6-character code via Copy or WhatsApp → friends join live via **Groups → Join by Code** and see expenses, balances, chat, and polls update in real time across Web and Android.
- **Smart Debt Simplifier:** Minimizes group transfers (e.g., reducing 9 payments down to 3) with a clear before/after settlement plan.
- **UPI QR & Deep-Link Settle-Up:** Generates an instant scannable UPI QR code + `upi://pay` link prefilled with exact amount and note, backed by **idempotency protection** (prevents double-counting) and receiver confirmation.
- **WhatsApp Sharing Everywhere:** 1-tap WhatsApp links for Group Invites, Payment Nudges, Settlement Reminders, and shareable **Trip Wrapped** cards.
- **In-Group Chat & Live Polls:** Real-time messages, embedded expense cards, live group voting polls, and emoji reactions (`👍 ❤️ 🔥 😂`).

### 📊 Modern Fintech Dashboard & Utilities
- **Circular Category Donut + Per-Category Progress Bars:** Large center-total ring chart with icon, `%`, `₹` amount, and color-coded horizontal bars.
- **Weekly Dual-Bar Overview:** Compares **You Paid (emerald)** vs. **Your Share (coral)** per weekday, plus `You Owe` / `You Are Owed` sparkline KPI cards.
- **Live Group Budget Tracker:** Real-time budget progress bar with remaining amount, `>= 80%` smart insights, and red over-budget alerts (`> 100%`).
- **Frosted Floating Mobile Nav & Dark Mode:** Clean responsive desktop sidebar + floating pill mobile bottom navigation + Light/Dark theme + English/Hindi toggle (`en`/`hi`).
- **Import / Export & Zero Fake Data:** Fresh accounts start cleanly at `₹0` (with an optional `Load Demo Data` button for demos), plus Splitwise CSV import, CSV export, and JSON backup/restore.

---

## 🏗️ Architecture & Tech Stack

```mermaid
flowchart LR
    Web["Web App (Cloudflare Pages — splitlyy.pages.dev)"] --> FBAuth["Firebase Auth (Google / Email / Guest)"]
    APK["Android APK (Capacitor 9)"] --> FBAuth
    Web --> RTDB["Firebase Realtime Database (asia-southeast1)"]
    APK --> RTDB
    RTDB --> Users["/users/{uid} (profile, friends, joinedGroupIds)"]
    RTDB --> Codes["/inviteCodes/{CODE} -> groupId"]
    RTDB --> Groups["/sharedGroups/{groupId} (meta, memberUids, members, expenses, settlements, messages, activities)"]
```

| Layer | Technology |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons, Sonner Toasts |
| **State & Real-Time Sync** | Zustand + Firebase Realtime Database live `onValue` subscriptions |
| **Authentication** | Firebase Auth (Google Sign-In, Email/Password, Instant Guest Cloud Session) |
| **Data Visualization** | Recharts (Circular Donut, Dual-Bar Chart, Sparkline Area Charts) |
| **Payments & Sharing** | `qrcode.react` (UPI QR), `upi://pay` deep links, `wa.me` WhatsApp share links |
| **On-Device OCR & FX** | `tesseract.js` (local OCR), `open.er-api.com` (free no-key live FX + cached fallback) |
| **Mobile Packaging** | Capacitor (`@capacitor/android`) → Native Android APK |
| **Testing & Hosting** | Vitest (`11/11` money-math unit tests), Cloudflare Pages (`splitlyy.pages.dev`) |

---

## 📂 Project Structure

```text
splitwise-app/
├── database.rules.json          # Firebase RTDB multi-user security rules
├── firebase.json                # Firebase Hosting + RTDB configuration
├── capacitor.config.json        # Capacitor Android wrapper config
├── public/
│   ├── manifest.webmanifest     # PWA manifest
│   └── _redirects               # Cloudflare Pages SPA routing
└── src/
    ├── lib/firebase.ts          # Firebase Auth + Realtime Database initialization
    ├── store/useSplitlyStore.ts # Zustand store + real-time /sharedGroups sync & invite codes
    ├── types/splitly.ts         # Core domain types (Expense, Group, Settlement, Poll, Member)
    ├── utils/
    │   ├── math.ts              # Integer-paise splits, largest-remainder rounding, debt simplifier, Quick Add, FX, CSV
    │   ├── math.test.ts         # 11 unit tests for money correctness & idempotency
    │   └── i18n.ts              # English / Hindi localization helpers
    └── components/
        ├── AuthScreen.tsx           # Google, Email/Password & Guest sign-in
        ├── HomeDashboard.tsx        # Sparklines, dual-bar chart, circular donut + progress bars
        ├── GroupsView.tsx           # Group details, 6-char invite code, join modal, budget bar, Trip Wrapped
        ├── AdvancedSplitModal.tsx   # Auto-balancing % splits, 5 split modes, OCR, Quick Add, multi-currency
        ├── BalancesSimplifyPanel.tsx # Minimum-transfer debt simplifier & WhatsApp nudges
        ├── SettleUpModal.tsx        # UPI QR generator, deep link, duplicate-payment guard
        ├── GroupChatTab.tsx         # Live group chat, voting polls & reactions
        ├── ActivityView.tsx         # Searchable & filterable activity feed
        └── ProfileSettingsView.tsx  # Profile, UPI ID, friends, theme, language, CSV/JSON import & export
```

---

## 🚀 Getting Started

### Prerequisites
- **Node.js 22+** (`v22.12+` required for Vite 8)
- **npm 10+**

### 1. Clone & Run Locally
```bash
git clone https://github.com/rajashekharexe/Splitwise.git
cd Splitwise
npm install
npm run dev
```
Open `http://localhost:5173` in your browser.

### 2. Testing & Money Correctness
Run the Vitest unit test suite covering 2/3/5/7-way equal splits, custom percentages, shares, itemized bills with tax & discount, multi-currency conversion, debt simplification, and duplicate-payment prevention:
```bash
npx vitest run
```

### 3. Production Web Build & Deploy
```bash
npm run build
# Auto-deploys to Cloudflare Pages (https://splitlyy.pages.dev) on push to main
# Deploy Firebase RTDB security rules:
npx firebase-tools deploy --only database
```
*(The repository includes `.nvmrc`, `.node-version`, and `public/_redirects` for zero-config Cloudflare Pages auto-deploys.)*

### 4. Android APK Build
Requires **Android SDK** and **JDK 21+**:
```bash
npm run build
npx cap copy android
cd android
./gradlew assembleDebug
# Output APK: android/app/build/outputs/apk/debug/app-debug.apk
```

---

## 🔒 Security & Data Model Notes
- **Member-Scoped Access:** `/users/{uid}` is strictly readable/writable by the authenticated owner; `/sharedGroups/{groupId}` is readable/writable only by authenticated users listed in `memberUids/{uid} === true`.
- **Ledger-Derived Balances:** Balances are always recalculated from the ledger of active expenses and confirmed settlements rather than relying on mutable running counters.
- **No Paid API Keys in Client:** Exchange rates use a free public endpoint with automatic offline fallback; OCR runs locally in the browser.

---

## ⚠️ Known Limitations
- Local browser OCR (`Tesseract.js`) accuracy depends on receipt photo clarity and lighting, so every scan opens an editable review step before saving.
- UPI deep links (`upi://pay`) launch installed UPI apps directly on Android/iOS mobile devices; on desktop browsers, scan the generated UPI QR code with any UPI app.

---

<div align="center">

Built with 💚 during **INVICTUS 2026-27** · **Split freely. Live freely.**

</div>
