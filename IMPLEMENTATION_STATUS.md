# Ingredia — Implementation Status

## Completed Features (Batches 5–6)
- **Insights (UI-09)** loads on first tab open. Confirmed packaging stays separate from Open Food Facts. Wikipedia company matches and two bounded GNews searches have independent states and targeted retry.
- Scan results stay in memory. Provider requests use fixed hosts, timeouts and size limits. GNews uses a backend-only key, short-lived result cache and per-isolate budget.
- **Personalization (`POST /api/personalize`):** Evaluates confirmed label + ingredient intelligence against fictional demo profiles (`Avoid`, `Limit`, `Can't tell`, `No concern found`) with strict label-evidence grounding.
- **Personalization UI (UI-07, UI-08):** `ProfileForm.jsx` (guest single-page fictional form with searchable multi-select chips & custom entries) and `PersonalizationTab.jsx` (auto-evaluates saved family profiles, expanded verdict cards, expandable label evidence).
- **Auth & Family Management (UI-10, UI-11):** `AuthView.jsx` (Supabase email/password Sign in / Register, guest access preserved), `FamilyView.jsx` (compact directory, add/edit/delete with confirmation), and `supabase/migrations/20261229_family_members.sql` (RLS-enforced).

## Current API Contracts
- `GET /api/health` -> `200 { status: "ok" }`
- `POST /api/extract` -> `200 { extraction, meta: { latencyMs } }`
- `POST /api/analyze` -> `200 { analysis: { ingredients }, meta: { latencyMs, retrievalStatus } }`
- `POST /api/personalize` -> `200 { personalization: { profiles }, meta: { latencyMs } }`
- `POST /api/insights` accepts optional product, brand, manufacturer, barcode, category, quantity, optional sections and required ingredients [{name, indicator}]. Returns {insights: {product, company, productNews, ingredientNews}} with status and optional data per requested section.

## Important Files & Signatures
- `backend/src/gemma/client.js`: `@google/genai` SDK client (temp dev: `gemini-3.1-flash-lite`; final target: `gemma-4-26b-a4b-it`)
- `backend/src/analyze.js`: `createAnalyzeRouter()` (passes `{ id, name }` to `retrieveKnowledge`)
- `backend/src/personalize.js`: `createPersonalizeRouter()`
- `backend/src/insights/{router,providers}.js`, `frontend/src/lib/useInsights.js`, `frontend/src/components/InsightsTab.jsx`
- `frontend/src/lib/supabase.js`: Supabase Auth & `family_members` client
- `supabase/migrations/20261229_family_members.sql`: `public.family_members` schema + RLS

## Pending Features
- Resolve intermittent Google AI extraction timeouts. Final Gemma 4 live verification and Ollama integration remain pending.
- Cross-account RLS verification and production deployment.
- Server-side account deletion endpoint.

## Known Limitations
- Authentication and family CRUD passed owner manual tests. Cross-account isolation remains unverified.
- Live OFF barcode and Wikipedia company lookups succeeded. OFF name lookup returned ambiguous candidates. GNews product search succeeded, ingredient search returned 429. Ingredient results verified with fixtures only.
- GNews free plan is noncommercial, delayed 12 hours, 100 requests/day. No shared cross-isolate quota enforcement.
- In-memory concurrency/rate-limit controls are per-isolate in Cloudflare Workers.

## Verification Commands
- `npm run verify` builds the frontend and runs backend tests including local Worker checks.
- `node --test backend/gemma.test.js backend/extract.test.js backend/analyze.test.js backend/personalize.test.js`
