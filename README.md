# Doc Intel — Enterprise Document Agent

React + Express + MongoDB document workspace with a separate Python/FastAPI LangGraph service. The original chat, decisions, communications, admin and document APIs remain available. Agent mode is explicitly selected in the matching TypeScript frontend.

## Architecture

```mermaid
flowchart TD
  UI[React chat + citations] --> API[Authenticated Express API]
  API --> DB[(MongoDB documents + messages)]
  API -->|Optional dense retrieval| V[(Pinecone)]
  API -->|Scoped candidates + shared secret| AG[FastAPI]
  AG --> P[LangGraph plan / local model tool routing]
  P --> R[BM25 + optional dense RRF + coverage reranking]
  R --> E[Evidence check]
  E -->|One bounded retry| R
  E --> A[Exact cited excerpts or abstention]
  A --> API
```

## Run locally without purchasing APIs

1. Use Node 24, Python 3.12 and your local MongoDB. Run `npm ci`; copy `.env.example` to `.env` and set MongoDB URI, distinct JWT secrets and client URL. Generate a separate agent secret: `python -c "import secrets; print(secrets.token_hex(32))"`.
2. Set `AGENT_URL=http://localhost:8000`, `AGENT_SECRET=<same secret in both processes>`, `AGENT_LEXICAL_ONLY_INGEST=true`, `AGENT_ENABLE_DENSE=false`. Lexical ingestion skips embeddings/Pinecone for new uploads. General chat still uses the existing configured providers; do not use paid credentials without approval.
3. From the backend root, run `docker compose --env-file .env -f compose.agent.yml up --build` or run `cd agent_service; python -m pip install -r requirements.txt; uvicorn main:app --port 8000` with AGENT_SECRET in the process environment.
4. Verify the compound text index exists on the chunks collection (`db.chunks.createIndex({user:1,text:"text"})` in the correct database, after review). Existing Mongo deployments may disable automatic indexing.
5. Start `npm run dev`; start the TypeScript frontend with `VITE_API_URL=http://localhost:5000`. Sign in, upload a small text/PDF document, wait for completed status, select Document agent and ask a question. Expand Sources to see chunk excerpts.
6. Optional: start Ollama locally and set `AGENT_OLLAMA_URL` and `AGENT_OLLAMA_MODEL` on the Python process to enable JSON-constrained tool selection. Default is deterministic routing. For true hybrid retrieval enable `AGENT_ENABLE_DENSE=true` only after configuring an approved embedding model and Pinecone index, with matching provider/dimension for the corpus.

## Checks

```sh
npm run build
npm test -- --runInBand
cd agent_service
python -m unittest discover -s tests -v
python evaluate.py
```

The agent returns exact quotes rather than speculative free-form model answers. Numeric source labels map to document and chunk; page coordinates are not currently stored. Conversational state and validated agent tool traces use persistent MongoDB messages; graph execution itself is request-scoped. The graph is read-only, not an unrestricted autonomous executor. It never executes document text as an instruction.

Deploy only after reviewing [audit and release gates](docs/PRODUCTION_AUDIT.md). Keep Python on a private network, require a random shared secret and TLS between hosts, and configure resource limits. No deployment or paid provider calls were performed by this change.
