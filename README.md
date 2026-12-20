# Doc Intel — Enterprise Document Agent

A React/Express/MongoDB document application with a Python FastAPI and LangGraph agent. The document agent runs without a model daemon or paid API. Its default answers are extractive and cited; optionally enable hosted free-model answer synthesis, with claim checks and an extractive fallback. General chat remains separate, requiring an explicitly configured legacy hosted provider.

## Architecture
```mermaid
flowchart TD
  UI[React document agent] --> API[Authenticated Express API]
  API --> DB[(MongoDB + GridFS)]
  API --> Worker[Leased ingestion worker]
  Worker --> DB
  API -->|Optional dense rank| V[(Existing Pinecone index)]
  API -->|Scoped candidate passages| AG[Private FastAPI LangGraph]
  AG --> R[Plan / hybrid rank / evidence check / retry]
  R -->|Explicit consent| M[OpenRouter free model]
  M --> C[Claim references + verifier]
  C -->|Failure| F[Exact excerpts]
  R --> F
  C --> API
  F --> API
```

## Run without external model or vector APIs

1. Clone the backend and TypeScript frontend development branches. Install Node 24 and Python 3.12. Copy `.env.example` to `.env`. Set the three independent auth secrets and a separate random agent secret (at least 32 characters).
2. Set `AGENT_LEXICAL_ONLY_INGEST=true`, `AGENT_ENABLE_DENSE=false`, `AGENT_EXTERNAL_MODEL_ENABLED=false`. Use your local Mongo URI.
3. For a local Docker stack, set `MONGO_LOCAL_PASSWORD` to random hex and run `docker compose -f compose.stack.yml up --build`. MongoDB and agent are private; only the API is bound to loopback. Alternatively run `npm ci && npm run dev`, and separately `cd agent_service; python -m pip install -r requirements.txt; uvicorn main:app --port 8000` with AGENT_SECRET exported. The Node process uses `AGENT_URL=http://localhost:8000` when not in Docker.
4. Start frontend with `VITE_API_URL=http://localhost:5000`. Sign in, upload text or a text-based PDF, wait for processing and ask questions in Document agent. PDF pages are retained on newly ingested documents; old flattened PDFs must be manually re-uploaded.
5. Verify Mongo indexes (especially chunks compound text index `{user:1,text:"text"}`); if auto-index is disabled, create indexes using the model definitions during maintenance.

## Optional free model (no paid fallback)

On the Python service set:
- `AGENT_EXTERNAL_MODEL_ENABLED=true`
- `AGENT_OPENROUTER_API_KEY` to your own key
- `AGENT_OPENROUTER_MODEL=openrouter/free` or an explicitly selected model ending in `:free`.

Use only after approving transfer of questions and selected document excerpts to a third-party provider. Do not upload confidential documents to the external model without the appropriate agreement. Free availability, model behavior and quotas vary. Invalid model IDs, rejected claims, rate limits and outages fall back to extractive responses. The second model call checks claims; it does not prove semantic correctness.

For opt-in semantic hybrid retrieval, configure a supported hosted embedding provider and an existing Pinecone index with the same provider/dimension as the indexed corpus. Set `AGENT_ENABLE_DENSE=true` and `AGENT_LEXICAL_ONLY_INGEST=false`. No index is created without separate `ALLOW_PINECONE_CREATE=true`. Re-upload any documents previously indexed using the removed model provider; old incompatible vectors are excluded. General chat uses dense search only when explicitly enabled.

## Verification
```sh
npm run build
npm test -- --runInBand
cd agent_service
python -m unittest discover -s tests -v
python evaluate.py
```
CI includes a disposable MongoDB service integration test. Locally it is skipped unless DOCINTEL_TEST_MONGO_URI is explicitly set.

See [release gates](docs/PRODUCTION_AUDIT.md). Public deployment requires actual provider checks, integration CI results, privacy review, and load/security testing. Do not deploy with example secrets.
