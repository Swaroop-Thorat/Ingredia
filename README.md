# Ingredia

Phase 1 checks browser connectivity to a shared Express health endpoint.
Use Node 22.14 or newer in the 22.x line and npm 10. From the repository root run `npm ci` once.

| Command | Purpose |
| --- | --- |
| `npm run dev:api` | Start Express on http://127.0.0.1:8787 |
| `npm run dev:worker` | Alternatively run the API locally in Wrangler on the same port |
| `npm run dev` | In a second terminal open http://127.0.0.1:5173 |
| `npm run build` | Build the frontend into `frontend/dist` |
| `npm run verify` | Build and test health and CORS on temporary Node and Worker servers |

Open the frontend using the exact origin above. Expect **API connected** and HTTP 200 from `GET /api/health`. No credentials are needed.

- `frontend/src/` contains the temporary React page and Tailwind theme. Cloudflare Pages uses the repository root, `npm run build`, and output directory `frontend/dist`. Set `VITE_API_BASE_URL` to the Worker origin before a hosted build.
- `backend/src/` contains the shared app and separate Node and Worker entry points. `backend/wrangler.jsonc` enables Node compatibility. Set `ALLOWED_ORIGINS` to comma-separated exact frontend origins without trailing slashes. The local Wrangler environment allows the development origin. The hosted Worker grants no cross-origin access by default.

Optional local overrides go in `frontend/.env.local`, `backend/.env` for Node or `backend/.dev.vars.local` for Wrangler's local environment. See each workspace's `.env.example`. All Vite-prefixed values are public. Keep server credentials in ignored backend files or Worker secrets.

## Phase 2 knowledge retrieval

The internal Express service `app.locals.retrieveKnowledge(items)` accepts 1–100 ordered occurrences such as `{ id: 'a', name: 'Lecithin', identifier: 'INS 322(i)' }`. Supply a name, one identifier, or both. Keep the original label alongside the request. The service returns ordered results and shared ingredient details keyed by ID. Treat `source_unavailable` separately from `unmatched`. Ambiguous and conflicting candidates require review.

The RPC in `supabase/migrations/` selects up to three scientific records and three regulations per candidate. These are samples. Check dates, jurisdiction, category, limitations and truncation before interpreting them. Truncated excerpts cannot establish conclusions.

`npm run verify:knowledge` runs live read-only checks using `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` from the backend and `VITE_SUPABASE_PUBLISHABLE_KEY` from the frontend. Use keys from the same project. The local Worker test receives only the two Supabase backend settings. No retrieval route is registered.
