# Ingredia — Implementation Status

## Completed Features (Batch 7B)
- Personalization hotfix: reproduced HTTP 500 when packaging email text reached the prompt privacy guard. Redact emails from the model-bound copy only. Remaining contact markers, duplicate IDs and stale analysis fail closed with distinct 400 codes. Original browser payload unavailable for attribution.
- Chrome with representative 10-ingredient label, six observations and two fictional saved-profile fixtures, live Supabase retrieval and Ollama gemma4:e2b: analysis 200 (58.4s), personalization 200 (19.0s), both cards rendered. Ingredients remained available. Production build, 35 tests and mocked Google Worker probe passed.
- Ollama 0.40.26 / gemma4:e2b verified at 8192 context, temperature 0, thinking off. Set OLLAMA_NUM_CTX to 4096–16384. No model switch or database changes.
- Reproduced analysis 502 from empty uncertainty arrays on unmatched ingredients. Ollama schemas now constrain ordered IDs, references, uncertainty and personalization evidence. Validation stays strict. Retry feedback uses safe paths and codes.
- Explicit trailing codes such as Tartrazine (INS 102) are split only for retrieval. The original label stays intact.
- Live local HTTP checks passed for synthetic two-image extraction, four-ingredient analysis with Supabase and fictional personalization. The frontend allows 150s for the 120s shared inference deadline plus retrieval and transport.
- Insights (UI-09) is implemented with independent provider states and per-scan caching.
- **Dual-Provider AI Client (`backend/src/gemma/client.js`):** Supports `AI_PROVIDER=google` (`@google/genai`, default `gemma-4-26b-a4b-it`) and `AI_PROVIDER=ollama` (local `http://127.0.0.1:11434/api/chat`, `gemma4:e2b`, no Google key required).
- **Analysis Quality (`backend/src/gemma/prompts.js`):** Updated `generalPrompt` to require plain-language health context, classify quantity-dependent concerns (e.g. added sugars, sodium) as `Orange`, separate environmental concerns from health ratings, and cite matched `evidence`/`regulations` IDs.
- **Core Workflow:** Home → Guided Capture (`getUserMedia` + gallery) → `POST /api/extract` → Verification → `POST /api/analyze` (UI-06) → `POST /api/personalize` (UI-07/UI-08) → Supabase Auth & Family CRUD (UI-10/UI-11).

## Current API Contracts
- `GET /api/health` -> `200 { status: "ok" }`
- `POST /api/extract` -> `200 { extraction, meta: { latencyMs } }`
- `POST /api/analyze` -> `200 { analysis: { ingredients }, meta: { latencyMs, retrievalStatus } }`
- `POST /api/personalize` -> `200 { personalization: { profiles }, meta: { latencyMs } }`
- `POST /api/insights` -> `200 { insights: { product, company, productNews, ingredientNews } }`

## Pending Features
- Cross-account RLS verification and production deployment.
- Server-side account deletion endpoint.

## Known Limitations
- Local Ollama does not provide hosted Worker inference. Longer scans may exceed the context or timeout. Model classifications can vary between runs.
- Google extraction timeouts and final hosted Gemma 4 live verification remain outstanding. GNews ingredient search previously returned HTTP 429.
- Google Gemma 4 (`gemma-4-26b-a4b-it`) intermittently returns HTTP 503 under high demand.

## Verification Commands
- `npm run verify` builds the frontend, runs the full backend regression suite and checks the local Worker with mocked Google generation.
- `node --test backend/gemma.test.js backend/ollama.test.js backend/extract.test.js backend/analyze.test.js backend/personalize.test.js`
