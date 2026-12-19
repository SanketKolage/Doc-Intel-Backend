# Render staging (zero-cost target)

Apply the root render.yaml from feature/enterprise-agent-rag, never main.
Two Free web services are declared; no paid products, disks, previews or
automatic deployments. Existing main services are not modified. Render
free hours and build/bandwidth allowances are shared at workspace level;
check no payment method or appropriate spending limits before applying.

The app Docker build checks out the exact public frontend commit specified
in Dockerfile.render. Same-origin static delivery preserves secure Lax
refresh cookies and avoids third-party cookie dependencies. Frontend
updates require intentionally advancing FRONTEND_COMMIT and redeploying.

## Secrets and durable data

Provide MONGODB_URI through Render's secret input (never commit it); use a
dedicated Atlas free cluster database and database user with access limited
to that database. Allow only the applicable Render outbound network where
possible. Render generates JWT and internal agent secrets and wires the agent
public HTTPS URL automatically. The agent rejects requests without its secret.
Never put the agent secret in the frontend.

The default agent is evidence-extractive, with no external model bill.
For an optional hosted model, set AGENT_OPENROUTER_API_KEY on the *agent*
service and AGENT_OPENROUTER_MODEL=openrouter/free, then set
AGENT_EXTERNAL_MODEL_ENABLED=true only after confirming free access and
consent to sending excerpts to the model provider. No paid fallback.
Dense retrieval stays off unless separately configured and cost-reviewed.

## Verification

After the deploy status is live, request /api/health and /health respectively.
Open the app and register a test account, upload a synthetic PDF or text
file, wait for completed ingestion, ask a question in Agent mode and
check citations and persisted conversation. Ask an unrelated question
and confirm abstention; check access isolation with a second account.
Remove test documents after validation. Test login/refresh, direct SPA
navigation, and cold start. Free service cold starts can take a minute;
the gateway permits a bounded 120-second timeout and SSE heartbeat.
Do not use automated keep-alive pings to circumvent free service limits.
This is a portfolio/staging environment, not an uptime-critical production SLA.
