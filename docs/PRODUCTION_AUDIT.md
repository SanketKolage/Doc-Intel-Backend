# Source audit and release gates — 2026-12-19

## Scope and frontend selection
Reviewed GitHub file trees and downloaded text sources/configuration for:
- Backend main 0818377d03f04301d8ce3c08daa49492bf2c23a3 (Aug 28, 2026)
- Frontend main 36c3fe7106698bb71855291e1e4c9e2b1e6b6158 (Aug 28, 2026)
- Frontend-v1 main b03f4f9f18eba545d9bb77bd570bd07b73d948a9 (Jul 17, 2026)

Choose Frontend (TypeScript): its /api/chat SSE, conversations, document POST, decisions, communications and admin endpoints match backend routes. Frontend-v1 uses /query and /documents/upload which the current backend does not expose. v1 compiles but is an older incompatible client. Live deployed frontend was not independently verified. Binary assets and embedded ZIP were not audited.

## Findings and remediation
| Severity | Finding | Status |
|---|---|---|
| High | Pinecone namespace is scoped, but Mongo hydration originally queried vector IDs and document IDs without owner filters | Added owner and completed-status checks |
| High | Rerank fallback used fabricated 1.0-ish relevance, potentially reporting high confidence | Preserves actual similarity instead |
| High | Existing general chat allows model to supplement document evidence without citations and embeds untrusted excerpts into system prompt | New agent is extractive, scoped and abstains; original general chat remains separate |
| High | Admin deletion explicitly skips document/GridFS/vector cleanup; revoked roles and deleted accounts can retain JWT access until expiry | Release blocker: implement revocation + durable cleanup |
| High | Ingestion starts an in-process background task and may be lost on restart; vector and Mongo writes are not transactional | Release blocker: durable queue, retries, reconciliation and deletion races |
| Medium | Frontend chat sends includeSources:false and ignores sources event | New mode requests and renders citations |
| Medium | Detection failures cached rejected promise | Clear failed provider promise to allow retry |
| Medium | Access tokens in localStorage and refresh tokens stored raw | Harden session strategy, rotation and hashed refresh storage before public release |
| Medium | MIME checks trust client content type; PDFs flattened, no page-level metadata; OCR is English image OCR | Add content inspection, page-aware parsing, sandbox and extraction limits |
| Medium | Pino request headers may include session credentials | Redacted authorization/cookies; generic SSE errors |
| Medium | Dense embeddings may mix models of equal dimensions; Pinecone creates index automatically | Keep dense off by default; enforce provider/version and cost gates |
| Medium | Legacy client mismatches backend routes | Leave v1 unchanged except audit documentation |
| Medium | Candidate retrieval capped; lexical search needs text index | Documented migration and bounds; benchmark retrieval at scale |
| Medium | No comprehensive dependency or penetration test and no live DB integration tests | Pending |

## Agent implementation
Account-scoped indexed text candidate retrieval; optional existing vector search; RRF and BM25; lightweight lexical coverage reranking (not trained cross-encoder); bounded LangGraph route/search/verify/retry; optional local Ollama structured tool routing; exact excerpts with chunk citations; insufficient evidence refusal. No writes or external model calls from agent by default. API validates returned source identity and quote against authorized candidates. Existing Mongo conversation storage provides persistent history and validated tool traces; no resumable LangGraph checkpoint store yet.

## Release gates
- Verify index migration and tenant isolation with real Mongo and test accounts, upload/delete/restore, and run browser SSE smoke tests.
- Test local Ollama and dense retrieval against a consented, labeled corpus; add cross-encoder, answer synthesis with claim-level evidence verification and real retrieval metrics (recall/MRR), adversarial tests, and latency/load measurements.
- Introduce durable ingestion jobs, page-level metadata, retention/deletion, quotas, audit retention, backups/restore and deployment network controls.
- Pin transitive Python dependencies and review advisories, build containers, enable CI checks, and review infrastructure before merging.
- Validate production provider budget. No paid calls, merge, or deployment approved or performed.

## Phase 2 updates (development branch)
- Removed the previous local-model daemon from all runtime provider registries, code and environment settings. Hosted free-only model selection is disabled by default; failed structured generation or verification falls back to cited excerpts. No API keys or third-party document transfers were performed in development.
- Durable Mongo queue: persisted input, atomic lease claims, renewal, bounded retries and staged chunk generations; retrieval filters to completed active generations. Abandoned generation cleanup is best effort; orphan reconciliation under ambiguous network errors and destructive concurrent operations remains a release gate.
- New PDF uploads retain page numbers per chunk. Legacy flattened PDFs have chunk-only citations until re-uploaded.
- Admin deletion attempts GridFS/chunk/vector cleanup before removing account; disables account and revokes refresh tokens first. Auth middleware consults current role/account. Partial deletion can be retried; in-flight requests and storage-wide orphan scans require further validation.
- Default ingestion and agent search need no embedding or vector API. Dense search rejects mismatched provider/dimension; automatic index creation is opt-in. Legacy general chat still needs a configured hosted provider.
- Added source-page and tool-trace UI, Mongo integration CI and tests for queue claims/retries, evidence scope, free-model policy and claim verification.
- Remaining: actual free-provider end-to-end test with consent, data policy review, full container test, semantic relevance benchmark on representative docs, model-based reranker, graph checkpoint/resume if required, OCR for scanned PDFs, durable distributed quotas, backups and load/penetration testing. No live deployment, cost, or main merge was performed. This is a release candidate, not a certified production service.
