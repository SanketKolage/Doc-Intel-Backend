"""Optional local model routing; no arbitrary tools, no hosted fallback."""
import os
import httpx

def choose_tool(question, default):
    model = os.getenv("AGENT_OLLAMA_MODEL", "")
    if not model:
        return default
    # Fixed operator-configured destination; no URLs derived from documents or users.
    base = os.getenv("AGENT_OLLAMA_URL", "http://localhost:11434")
    try:
        result = httpx.post(base.rstrip("/")+"/api/chat", json={
            "model": model, "stream": False, "format": {"type":"object","properties":{"tool":{"type":"string","enum":["search_documents","compare_documents"]}},"required":["tool"]},
            "messages":[{"role":"system","content":"Select a read-only tool: search_documents for questions, compare_documents for cross-document comparison. Return only a JSON object with tool."},{"role":"user","content":question}],
            "options":{"temperature":0,"num_predict":40}}, timeout=8)
        result.raise_for_status()
        import json
        tool = json.loads(result.json()["message"]["content"])["tool"]
        return tool if tool in {"search_documents","compare_documents"} else default
    except (httpx.HTTPError, ValueError, KeyError, TypeError):
        return default
