# Live staging validation – 2026-12-20

Render staging only, free web services, no main merge.

- Gateway release: b58365b98a490fa78846b88a905ac964f8fbdfb8
- Agent release: ac919dfa0a75665cc83e3a00777fbe2bb5245149
- Frontend release: 5692de1e729aa90e64e586e2965aac6571d6ee8a
- Backend CI: https://github.com/SanketKolage/Doc-Intel-Backend/actions/runs/50590859539 (success)
- Frontend CI: https://github.com/SanketKolage/Doc-Intel-Frontend/actions/runs/50590729951 (success)

Readiness: API reported database=true, agent=true, localVector=true.
Agent reported configured=true, freeModelConfigured=false (OpenRouter API key not configured at test time).

| Synthetic text PDF | Bytes | Chunks | Upload + ingestion elapsed | Verified pages | Query elapsed |
|---|---:|---:|---:|---|---|
| 320 pages | 495579 | 640 | 27.52 s | 1, 160, 320 | 8.92, 9.15, 7.95 s |
| 500 pages | 775129 | 1000 | 27.85 s | 1, 250, 500 | 8.62, 8.62, 8.67 s |

Both downloaded byte-exactly. Two concurrent requests were used for the
first two queries per PDF. All six queries returned expected facts with
correct page citations and traces containing dense_candidates, hybrid_rank,
evidence_check and extractive_response. These are synthetic fixtures, not a
representative production recall or load benchmark. Local vector retrieval
is character-feature hashing, not neural semantic embeddings.

Run scripts/live_large_pdf_smoke.py with the staging URL and --pages 320
or --pages 500 to reproduce. Real hosted generation, OCR/scanned PDF
validation, sustained load, and backup/restore drills are remaining gates.
Free Render instances have cold starts and no always-on production guarantee.
