# Mi Diario

A cross-platform personal journaling, life-tracking, and routine-scheduling application built with **React 19**, **Vite**, **Firebase**, **Capacitor 9 (Android)**, and a containerized **LaTeX-to-PDF microservice (Tectonic on Cloud Run)**.

Originally designed around a classic retro **Twitter 2010** visual aesthetic, the project combines rich-text daily journaling, long-term mood analytics, goal tracking, a multi-variant scheduling engine, custom native Android widgets and alarms, quota-optimized offline caching, and publication-quality PDF export.

---

## Architecture Overview

```mermaid
flowchart LR
    subgraph Client["Web & Android Client (React 19 + Vite + Capacitor 9)"]
        UI["Journal, Goals, Trajectory & Agenda UI"]
        Cache["IndexedDB Local Cache"]
        Bridge["Capacitor Native Bridge"]
    end

    subgraph Android["Custom Native Android Plugins (Java)"]
        Widgets["Adaptive Home-Screen Widgets\n(Schedule & Next Class)"]
        Alarms["Exact Notifications\n(AlarmManager)"]
        Export["MediaStore Export\n(PNG & PDF + Share)"]
        AuthNat["Native Google Sign-In"]
    end

    subgraph Firebase["Firebase Backend"]
        FBAuth["Firebase Authentication"]
        FS["Cloud Firestore\n(RBAC Rules + appMeta/diarySync)"]
    end

    subgraph PDF["Containerized PDF Service (Cloud Run)"]
        API["Express API + Firebase Admin\n(Bearer Token & RBAC Check)"]
        Tex["HTML DOM → LaTeX Compiler\n(Tectonic / XeTeX)"]
    end

    UI <--> Cache
    Cache <-->|"Delta Sync (Diff Batches)"| FS
    UI <--> FBAuth
    UI --> Bridge
    Bridge --> Widgets
    Bridge --> Alarms
    Bridge --> Export
    Bridge --> AuthNat
    UI -->|"POST /export-pdf (ID Token)"| API
    API -->|"Verify UID & Permission"| FBAuth
    API -->|"Check canExportPdf"| FS
    API --> Tex
```

---

## Core Modules

### 1. Daily Thoughts (Rich-Text Journal)
- Built with **TipTap 3** (`starter-kit`, `text-align`, `placeholder`) and sanitized with **DOMPurify**.
- Supports debounced autosave, explicit `Ctrl/Cmd+S` save confirmation, live word/character counts, and date navigation.
- Quick-access entry history drawer with viewport-aware positioning, bounded scroll height, and snippet truncation.

### 2. Agenda & Smart Scheduling
- **Dual views:** Weekly Schedule Grid and Monthly/Daily Calendar with seamless switching and persistent user preferences (`agendaDefaultView`, `agendaWeekStart`).
- **Drag-and-drop scheduling:** Smooth block reordering and rescheduling across days and time slots supporting both mouse and touch input, strictly clamped to configured operating hours and days.
- **Schedule variants & alternating slots:** Multi-variant schedules and per-slot alternation modes (`interleaved`, `specific_weeks`, and `overlap`/uncertain), including mutually exclusive *empty-side* toggles when a class only meets on one half of a cycle.
- **Operating windows & named break periods:** Configurable daily hours, active weekdays, and date-ranged rest periods (e.g., holidays/recesses) that automatically suppress class alerts and drive live status indicators.
- **Unified next-class resolution:** Crosses operating window, break periods, and alternating rules to display exact contextual timing (e.g., next class tomorrow, in *n* days, next week, or full future date) and uses hesitant wording for uncertain (`overlap`) slots.
- **Responsive subject labels:** Optional `shortTitle` fallback triggered dynamically when a subject's full name overflows its container across web views, exports, and Android widgets.
- **Recurring events:** Single date, weekly range, monthly day-of-month, and monthly ordinal recurrence modes.
- **Day-detail view with word-level pagination:** Pairs a zoomable daily timeline with the matching journal entry paginated inside a custom off-screen DOM measurement engine (`paginateHtml.js`) that splits paragraphs and list items **by words** in the remaining vertical space while preserving inline formatting and `<ol>` numbering.
- **Schedule PNG export:** High-resolution HTML5 Canvas renderer reproducing the schedule grid with auto-fitted time ranges, break indicators, and alternating icons.

### 3. Life Trajectory (Analytics & Timeline)
- Interactive monthly happiness line/area chart powered by **Recharts** with customizable range filtering.
- Categorized historical milestones supporting present descriptions, future outlook notes, and date spans.
- Full monthly ratings log with year-based filtering and visual indicators.

### 4. Goals & Personal Index
- Goal management with custom categories, status tracking, and bidirectional links to trajectory milestones.
- Reference/character index with drag-and-drop reordering, franchise logos, client-side image cropping, and automated compression.

---

## Engineering Highlights

### Quota-Optimized Offline-First Sync
Firestore reads and writes are minimized through a dedicated local caching and delta-sync pipeline (`src/utils/localCache.js`, `src/utils/storage.js`):
- **IndexedDB snapshot store** caches all 11 diary collections alongside a lightweight sync metadata document (`appMeta/diarySync`).
- **Incremental invalidation:** Only collections whose version stamp changed remotely are re-fetched from the server.
- **Diff-based batching:** Saves compare the new state against the confirmed snapshot and emit only changed/deleted documents inside atomic `writeBatch` commits.
- **Deduplicated media storage:** Embedded images are compressed client-side and stored by reference in a dedicated `media` collection to avoid bloating entity documents.

### Defense-in-Depth RBAC & Device Session Management
Access control is enforced server-side in [`firestore.rules`](./firestore.rules) with zero reliance on client-side checks:
- **Role hierarchy:** `owner` → ranked `admin` hierarchy (`hierarchy >= 1`) → `approved` user → `pending` applicant.
- **Delegable capabilities:**
  - `canEditDiary` & `canGrantEditDiary` (admins may only manage regular users or strictly lower-ranked admins).
  - `canExportPdf` (delegable by the owner or any admin who holds the permission).
- **Atomic username exclusivity:** A dedicated `/usernames/{usernameLower}` index guarded by `getAfter(...)` ensures unique handles during registration and renames, with cooldown enforcement for non-admin accounts.
- **Session limits & validation:** Tracks per-device active sessions with role-based caps, validates timestamp formats, blocks owner cloning or self-demotion, and strictly whitelists mutable fields on every create/update path.

### Custom Native Android Plugins & Adaptive Widgets
Beyond wrapping the web bundle, the Android client (`android/app/src/main/java/<package>/`) implements four custom Capacitor plugins and two adaptive home-screen widgets:
- **`ScheduleWidgetPlugin` & `ScheduleWidgetProvider` / `NextClassWidgetProvider`:**
  - Render crisp, Twitter-2010-styled bitmaps directly on Android `Canvas` with a 28dp rounded-card frame, boot-safe centered loading layout (`widget_loading.xml`), and adaptive compact/full layouts.
  - Share a unified deterministic auto-selection engine (`ScheduleWidgetStore`): selects the active schedule or the closest upcoming schedule within a **4-month horizon**, resolving ties strictly by *(1) duration, (2) total operating validity (`hours × days`), (3) distinct logical block count (avoiding double-counting alternating `A`/`B` pairs), and (4) non-variable block count*.
  - Enforces a **1-month switchable window** (anchored from today if a schedule is active, or from the closest upcoming schedule's start date otherwise) and automatically toggles the `"Cambiar"` picker button based on available alternatives or variants.
  - Mirrors web parity in `src/utils/agenda.js`, using `endDate` ascending as the primary web order with the same 4 tie-breakers on equal `endDate` and the 4-month upcoming cutoff.
- **`AgendaNotificationPlugin` / `Scheduler` / `Receiver`:**
  - Schedules local alerts via `AlarmManager` (20 minutes before scheduled classes; 6:00 PM the prior day and 10:00 AM on the day of all-day events), respects named break periods, reflects uncertain slots in notification text, and restores alarms on boot, time change, and app update.
- **`MediaExportPlugin`:**
  - General-purpose scoped-storage plugin saving generated PNG schedules (`Pictures/Mi Diario`) and PDF exports (`Downloads/Mi Diario`) via `MediaStore` on Android 10+ (with `WRITE_EXTERNAL_STORAGE` + `MediaScannerConnection` fallback for older APIs), followed by the native Android Share sheet.
- **`NativeGoogleAuthPlugin`:**
  - Bridges native Android Google authentication seamlessly into Firebase Auth.

### Containerized LaTeX-to-PDF Microservice (`pdf-service/`)
Exports the entire diary into a retro-styled PDF document using a dedicated Express microservice running **Tectonic (XeTeX)** on Google Cloud Run:
- **Authenticated & authorized:** Validates the Firebase Bearer ID token via `firebase-admin` and checks owner or `canExportPdf` permission before compiling.
- **Single-read client payload:** Fetches the complete diary in one optimized read path and posts structured sections to `POST /export-pdf`.
- **Safe HTML DOM → LaTeX conversion:** Parses TipTap rich-text HTML using a pure-JS lightweight DOM tree (no intermediate placeholder tokens), preserving formatting, headings, lists, links, blockquotes, and code blocks while escaping LaTeX control characters and ASCII quotes with Spanish Babel shorthands disabled (`es-noshorthands`) so every quote style renders verbatim.
- **Layout fidelity:** Custom `tcolorbox` retro cards (`twCard` unbreakable for compact items, `twCardLong` breakable for long entries), dedicated cover page with vector sky/cloud header, section page breaks, and rating progress bars.
- **Cost-conscious Docker & deployment:** Pre-warms TeX packages and Liberation fonts during `docker build` (on `node:20-alpine`), compiles each request inside an isolated `os.tmpdir()` directory with guaranteed cleanup, and includes a `deploy.sh` script that prunes previous Artifact Registry images and source archives to stay within free-tier storage limits.

### CI/CD Pipeline
- **Web:** Static production bundle built with Vite for hosting on platforms such as Cloudflare Pages.
- **Android APK:** Automated GitHub Actions workflow (`.github/workflows/build-android-apk.yml`) installing Node.js 24, Temurin Java 21, and the Android SDK, running `vite build` + Capacitor sync, and producing APK builds on pushes to `main` or manual dispatch.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, Vite 6, Tailwind CSS 4, Lucide React |
| **Rich Text & Data Viz** | TipTap 3, DOMPurify 3, Recharts 3 |
| **Backend & Auth** | Firebase 13 (Authentication, Cloud Firestore, Security Rules) |
| **Mobile Runtime** | Capacitor 9 (Android), Filesystem & Share plugins, custom Java plugins, Android `AppWidgetProvider` & `AlarmManager` |
| **PDF Microservice** | Node.js 20 (Alpine Docker), Express 4, Firebase Admin 13, Tectonic 0.15 (XeTeX + `tcolorbox` + `fancyhdr`) |
| **Build & Tooling** | GitHub Actions, Sharp, ES modules |

---

## Project Structure

```text
.
├── .github/workflows/
│   └── build-android-apk.yml        # Automated Capacitor Android APK build
├── android/
│   └── app/src/main/
│       ├── java/<package>/          # Custom plugins, widget providers/renderers & alarm receiver
│       └── res/                     # Widget layouts, loading state, vector drawables & XML metadata
├── pdf-service/
│   ├── Dockerfile                   # node:20-alpine + Tectonic 0.15 with cached TeX packages
│   ├── deploy.sh                    # Cloud Run deploy script with Artifact Registry cleanup
│   ├── index.js                     # Express API, Firebase token verification & HTML→LaTeX engine
│   ├── package.json
│   └── template.tex                 # Retro Twitter 2010 XeTeX/tcolorbox document template
├── src/
│   ├── components/                  # Feature views, editors, modals & shared UI primitives
│   ├── utils/
│   │   ├── agenda.js                # Scheduling, alternation, free periods, tie-breakers & layout
│   │   ├── authService.js           # Auth, RBAC helpers, usernames & device sessions
│   │   ├── localCache.js            # IndexedDB persistence layer
│   │   ├── notificationBridge.js    # JS ↔ Android exact-alarm sync bridge
│   │   ├── paginateHtml.js          # Off-screen DOM word-level HTML paginator
│   │   ├── pdfExport.js             # Single-read export payload, download & native share
│   │   ├── scheduleExport.js        # Canvas PNG schedule renderer & export
│   │   ├── storage.js               # Delta-sync Firestore repository & batch diffing
│   │   └── widgetBridge.js          # JS ↔ Android home-screen widget payload bridge
│   ├── App.jsx
│   └── index.css                    # Retro Twitter 2010 theme styles
├── firestore.rules                  # Production RBAC, hierarchy & schema validation rules
├── .env.example                     # Required frontend environment variable keys
└── package.json
```

---

## Getting Started

### Prerequisites
- **Node.js 20+** and `npm`
- A **Firebase project** with Authentication (Email/Password and/or Google) and Cloud Firestore enabled
- *(Optional, Android builds)* **JDK 21** and **Android SDK / Android Studio**
- *(Optional, PDF export)* **Docker** or **Google Cloud CLI (`gcloud`)**

### 1. Environment Variables
Copy `.env.example` to `.env.local` and fill in your project's configuration:

```env
VITE_FIREBASE_API_KEY=<your-firebase-api-key>
VITE_FIREBASE_AUTH_DOMAIN=<your-project>.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=<your-project-id>
VITE_FIREBASE_STORAGE_BUCKET=<your-project>.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=<your-sender-id>
VITE_FIREBASE_APP_ID=<your-app-id>
VITE_FIREBASE_MEASUREMENT_ID=<your-measurement-id>
VITE_OWNER_EMAIL=<owner-email@example.com>
VITE_GOOGLE_WEB_CLIENT_ID=<your-oauth-web-client-id>
VITE_ANDROID_APK_URL=<optional-apk-download-url>
VITE_PDF_SERVICE_URL=<your-pdf-service-url>
```

> **Note:** Update the owner email reference in `firestore.rules` and `pdf-service/index.js` (`OWNER_EMAIL` / `OWNER_UID` environment variables) to match your own Firebase project configuration.

### 2. Run Locally (Web)
```bash
npm install
npm run dev
```

### 3. Production Build & Android Sync
```bash
# Build web bundle
npm run build

# Build and sync web assets into the Android Capacitor project
npm run cap:sync

# Open in Android Studio
npm run cap:open
```

### 4. Deploy Firestore Security Rules
Deploy [`firestore.rules`](./firestore.rules) via the Firebase Console or CLI:
```bash
firebase deploy --only firestore:rules
```

### 5. Deploy the PDF Microservice (Cloud Run)
```bash
cd pdf-service
npm install
# Local execution (requires Google Application Default Credentials + Tectonic installed)
npm start

# Deploy to Cloud Run with automatic cleanup of older Artifact Registry images
chmod +x deploy.sh
./deploy.sh
```

---

## Key Design Decisions

- **Why IndexedDB + version-vector delta sync?** Personal diaries accumulate years of structured data and embedded images. Checking a single `appMeta/diarySync` document before reading collections keeps daily Firestore reads near zero and makes reloads feel instantaneous.
- **Why native Java Canvas widgets instead of WebViews?** Home-screen widgets run under strict Android `RemoteViews` constraints. Rendering bitmaps directly with `Canvas`, `Paint`, and `StaticLayout` guarantees crisp typography, exact 28dp rounding, predictable memory usage, and fast alarm-driven updates across device sizes.
- **Why Tectonic in a container instead of client-side PDF libraries?** Client-side HTML-to-PDF tools often break page boundaries mid-line and struggle with nuanced typography. Offloading to XeTeX/Tectonic inside a stateless Cloud Run container produces crisp vector typography, predictable card/page-break semantics, and zero impact on frontend bundle size.
- **Why custom word-level DOM pagination in day detail?** Splitting long journal entries only by `<p>` block leaves awkward half-empty pages on narrow screens. Measuring word boundaries in an off-screen mirror element fills every page cleanly while preserving rich-text markup and ordered-list continuity.

---

## Privacy Note

This README intentionally omits personal deployment identifiers, account details, and private journal content. The repository is configured via environment variables so any developer can run it against their own Firebase and Cloud Run instances.
