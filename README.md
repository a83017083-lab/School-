# Go School Homework Website — GBSSS No. 2 Uttam Nagar

A full-stack, offline-first school homework portal with role-based access for
Principal, Teachers, Students, and Parents.

## Project layout

```
gbsss-portal/
├── database/
│   └── schema.sql                     # PostgreSQL schema (all 6 required tables + support tables)
├── backend/
│   ├── server.js                      # Express entry point
│   ├── db/index.js                    # pg connection pool
│   ├── routes/auth.js                 # Login + Single Concurrent Session Lock
│   ├── middleware/geminiModeration.js # Gemini chatbot guardrails + audit logging
│   └── utils/
│       ├── studentIdGenerator.js      # Auto username + default password logic
│       └── accessCodeGenerator.js     # Daily Unique Class Access Code
└── frontend/
    ├── src/
    │   ├── App.jsx                    # Shell: header, theme toggle, watermark, layout
    │   ├── theme/tokens.css           # Design tokens (palette, type, glass surfaces)
    │   └── components/
    │       ├── SchoolLogo.jsx         # Circular glowing seal logo + watermark variant
    │       ├── SubstitutionTable.jsx  # Color-coded arrangement table
    │       └── ScanToDocument.jsx     # Webcam OCR capture + image-insertion editor
    └── public/service-worker.js       # Offline caching + Background Sync outbox
```

## How each spec requirement maps to code

| Requirement | Where |
|---|---|
| Circular glowing seal logo, watermark | `SchoolLogo.jsx`, used both in the header (glowing) and as a faint fixed watermark in `App.jsx` |
| Dark/light mode, glassmorphism | `tokens.css` (`[data-theme]` blocks, `.glass-panel`) |
| Single Concurrent Session Lock | `routes/auth.js` — `user_sessions` table + partial unique index + transaction that terminates prior sessions on new login |
| Auto student username generation | `utils/studentIdGenerator.js` → `generateUniqueUsername()` |
| DOB-based default password | `utils/studentIdGenerator.js` → `derivePasswordFromDOB()` |
| Daily Unique Class Access Code | `utils/accessCodeGenerator.js` |
| English/Hindi medium dual workspace | `classes_sections.medium` ENUM throughout schema; every assignment/notice query filters by medium |
| Principal targeted notice filters | `notices.target_filters` JSONB column storing checked class/section/medium combinations |
| Substitution table | `SubstitutionTable.jsx` + `substitutions`/`timetable_slots` tables |
| Scan-to-Document OCR + Insert Image | `ScanToDocument.jsx` (camera capture, cursor-position image insertion) |
| Offline-first PWA | `public/service-worker.js` (stale-while-revalidate + IndexedDB outbox + Background Sync) |
| Gemini chatbot with guardrails | `middleware/geminiModeration.js` — local blocklist + Gemini classifier pre-pass + `chatbot_audit` logging + Principal escalation flag |

## Setup

**Backend**
```bash
cd backend
npm install
cp .env.example .env   # fill in DATABASE_URL, JWT_SECRET, GEMINI_API_KEY
psql "$DATABASE_URL" -f ../database/schema.sql
npm run dev
```

**Frontend** (Vite + React + Tailwind assumed; wire `App.jsx` into your Vite
entry point and register `service-worker.js` in `main.jsx`):
```js
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/service-worker.js');
}
```

## Security notes
- Passwords are bcrypt-hashed (12 rounds); default DOB/PIN passwords force a
  reset on first login (`must_reset_password`).
- The Gemini API key lives only in `process.env.GEMINI_API_KEY` on the
  server — it is never sent to the browser.
- Every chatbot prompt is logged to `chatbot_audit`, blocked or not, so the
  Principal's dashboard has a full trail, not just the flagged ones.
- Class access codes use a confusable-character-free alphabet and
  constant-time comparison to resist timing attacks.

## What's scaffolded vs. what you'll extend
This delivers the architecture, schema, and the specific components called
out in the brief (branding, substitution table, scan-to-document, session
lock, ID/code generation, chatbot moderation). CRUD routes for
assignments/holidays/notices, the full onboarding modals, and the
production OCR/vision integration follow the same patterns shown here and
are the natural next slice to build.
