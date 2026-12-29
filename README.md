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

## Local Ollama and Google AI

For local Express, install Ollama with vision-capable Gemma 4, start the service, and run `ollama pull gemma4:e2b` if needed. Put these settings in the ignored `backend/.env` and restart `npm run dev:api`.

```dotenv
AI_PROVIDER=ollama
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=gemma4:e2b
OLLAMA_NUM_CTX=8192
```

Ollama 0.40.26 was verified locally at 8192 tokens on an RTX 2050. Values outside 4096–16384 or invalid settings fall back to 8192. Check `ollama ps` and the sanitized `[ai:usage]` counters before increasing the context. Larger windows require more memory. The context includes both input and output. Long labels may still exceed it. Temperature is zero and thinking is disabled for structured generation.

Each Ollama stage shares a 120-second deadline across at most two attempts. The frontend allows 150 seconds including retrieval and transfer. Cancel aborts the active request. Schema and semantic failures report field paths and codes, with one targeted correction attempt. Paths use zero-based indices. An unmatched ingredient requires explicit uncertainty and empty references.

For Google, set `AI_PROVIDER=google` or omit it. A deployed Worker cannot reach Ollama on your computer via loopback. Use the Google configuration for that runtime.

Set backend-only `GEMMA_API_KEY` and `GEMMA_MODEL` in the ignored Node environment or Worker bindings. The verified model ID is `gemma-4-26b-a4b-it`. Keep the demo restricted to adults and synthetic, non-sensitive data. Never submit real health data, account information or identifiable photos. The fictional flag is a caller assertion and cannot detect personal information in free text.

The internal `app.locals.gemma` methods return validated `data`, request `latencyMs` and token usage per attempt.

- `extract({ front, back, side? }, signal)` accepts base64 JPEG, PNG or WebP objects with `mimeType` and `data`. Strip metadata and validate uploads before use.
- `analyze(confirmed, retrieval, { budget, signal })` accepts confirmed ingredients with unique occurrence IDs and text, plus observations with IDs, field names and text. Use opaque IDs and the same order as retrieval. The default 16,000-byte evidence budget excludes prompt, label and schema. Increase it if identities alone exceed the budget.
- `personalize(confirmed, analysis.data, profiles, signal)` accepts fictional demo profiles marked `fictional: true`. Missing profiles skip generation. Never include real names or identifiers in confirmed text, profile terms or photos.

`npm run verify` uses simulated AI responses. `npm run verify:gemma -- metadata` checks model access. `npm run verify:gemma` uses live quota for a synthetic PNG probe in local workerd. Only invalid structured answers get one retry. Stop on quota errors and respect any `retryAfterMs` delay.
