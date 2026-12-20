# Zero-cost staging operations and production gates

Doc Intel has two explicit free Render services and a dedicated MongoDB Atlas
database. Do not activate any paid resources, automatic paid fallbacks, BYOK
providers, or paid embedding credentials. Free tiers do not provide an uptime SLA.

## Retrieval

With AGENT_ENABLE_LOCAL_VECTOR=true the gateway independently scans active,
account-scoped chunks with bounded character feature hashing (512 dimensions,
cosine similarity, up to 6,000 chunks or 8 seconds). This is a genuine numerical
vector ranking, but **not a pretrained semantic embedding**. BM25/keyword retrieval
and local vector ranks are fused with reciprocal rank fusion, then coverage and
exact phrase reranking. The graph records dense_candidates only if numerical
candidates were supplied. Its evidence checker still requires lexical support and
citations point to the original page. No external embedding provider is required.
Very large corpora may truncate the scan; use a proper semantic vector index
and benchmark recall before an enterprise rollout.

## Hosted free inference

Set AGENT_OPENROUTER_API_KEY privately on the agent service; never commit it.
Set AGENT_OPENROUTER_MODEL=openrouter/free and AGENT_EXTERNAL_MODEL_ENABLED=true.
The code accepts only openrouter/free or :free IDs, requests a zero prompt and
completion price ceiling, denies providers that collect data for training, and
requires JSON output support. No paid fallback; unavailable/rate-limited models
fall back to evidence extraction. The UI checkbox must be explicitly checked
for a question and selected excerpts to be transmitted. Do not send sensitive,
regulated, or confidential data without appropriate provider approval. External
model verifiers are probabilistic and not a formal factual guarantee.

## Live checks

Use /api/health for liveness, /api/ready for database and agent configuration
readiness, and /health on the Python agent. Render logs contain bounded agent
duration, source count, step labels and provider error status, not question
or evidence content. Monitor Render events for failures and MongoDB metrics for
connection/storage saturation. Set notifications for deploy failures in the
Dashboard. No external keep-alive jobs. Run explicitly, on staging only:

    python scripts/live_large_pdf_smoke.py https://<staging-host> --pages 320

Add --hosted only when free inference is enabled and for synthetic data.
The smoke generates a real text PDF, validates citations early/middle/last,
uses two concurrent queries and deletes its test documents/conversations.
Test accounts remain because account deletion is not implemented.

## Scanned PDF handling

Text-empty PDF pages are rendered locally with Poppler and OCR'd with Tesseract
English data included in the Docker image. The worker processes them sequentially,
with a maximum of 12 text-empty pages per document, 1600-pixel longest image edge,
15-second subprocess limits and 90-second OCR budget. Larger scans must be split
or converted to searchable PDFs before upload. OCR is best-effort (particularly
tables, handwriting and low-resolution scans); mixed pages with an existing text
layer are not OCR'd. Use Docker or install `poppler-utils tesseract-ocr
tesseract-ocr-eng` locally. Temporary OCR files are removed after processing;
no document is sent to an OCR provider.

    python scripts/live_large_pdf_smoke.py https://<staging-host> --pages 4 --scanned
    python scripts/live_large_pdf_smoke.py https://<staging-host> --pages 10 --rounds 4

Scanned fixture generation requires Pillow and DejaVu Sans. CI verifies local OCR
and oversized-scan rejection. The repeated-query test is a bounded smoke, not a
capacity benchmark.

## Backups and restore

Atlas free clusters do not supply the same managed backup guarantees as paid
clusters. Owner: install MongoDB Database Tools from the official vendor,
use a dedicated least-privilege backup user and an encrypted local directory,
and run a logical backup (including GridFS) with mongodump against the staging
database. Keep credentials out of shell history and Git; use a protected local
config file or interactive authentication. Restore into a separate test database
with mongorestore, compare document/chunk/message counts and sample downloads,
and record the recovery point and recovery time. Never overwrite the live
database during a restore drill. Schedule backups only on owner-controlled
equipment with encrypted storage. No backup or recovery guarantee until the
owner performs and verifies the drill.

## Release gate

Run unit, integration and synthetic evaluation CI; deploy the agent before
the gateway; confirm endpoints and smoke results; preserve main. Roll back to
a previous staging build only after checking data compatibility. For commercial
production, require capacity/load and restore drills, monitoring alert ownership,
secret rotation, tenant quotas, retention/deletion policy, security review,
and an availability plan appropriate to the service's actual demand.
