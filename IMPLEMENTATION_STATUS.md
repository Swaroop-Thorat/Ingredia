# Ingredia — Implementation Status

## Completed Features (Batch 5)
- **Personalization (`POST /api/personalize`):** Evaluates confirmed label + ingredient intelligence against fictional demo profiles (`Avoid`, `Limit`, `Can't tell`, `No concern found`) with strict label-evidence grounding.
- **Personalization UI (UI-07, UI-08):** `ProfileForm.jsx` (guest single-page fictional form with searchable multi-select chips & custom entries) and `PersonalizationTab.jsx` (auto-evaluates saved family profiles, expanded verdict cards, expandable label evidence).
- **Auth & Family Management (UI-10, UI-11):** `AuthView.jsx` (Supabase email/password Sign in / Register, guest access preserved), `FamilyView.jsx` (compact directory, add/edit/delete with confirmation), and `supabase/migrations/20261229_family_members.sql` (RLS-enforced).

## Current API Contracts
- `GET /api/health` -> `200 { status: "ok" }`
- `POST /api/extract` -> `200 { extraction, meta: { latencyMs } }`
- `POST /api/analyze` -> `200 { analysis: { ingredients }, meta: { latencyMs, retrievalStatus } }`
- `POST /api/personalize` -> `200 { personalization: { profiles }, meta: { latencyMs } }`

## Important Files & Signatures
- `backend/src/gemma/client.js`: `@google/genai` SDK client (temp dev: `gemini-3.1-flash-lite`; final target: `gemma-4-26b-a4b-it`)
- `backend/src/personalize.js`: `createPersonalizeRouter()`
- `frontend/src/lib/supabase.js`: Supabase Auth & `family_members` client
- `supabase/migrations/20261229_family_members.sql`: `public.family_members` schema + RLS

## Pending Features
- Insights tab (UI-09): Open Food Facts, MediaWiki, GNews.
- Server-side account deletion endpoint.

## Known Limitations
- `public.family_members` migration is saved locally and pending application to Supabase if not yet applied.
- In-memory concurrency/rate-limit controls are per-isolate in Cloudflare Workers.

## Verification Commands
- `npm run build`
- `node --test backend/gemma.test.js backend/extract.test.js backend/analyze.test.js backend/personalize.test.js`
