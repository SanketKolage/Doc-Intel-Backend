"""Read-only LangGraph tool workflow with bounded retrieval retry."""
from typing import TypedDict
from langgraph.graph import StateGraph, START, END
from retrieval import retrieve, evidence
from hosted_model import choose_tool, synthesize, enabled

class State(TypedDict, total=False):
    question: str
    allowExternalModel: bool
    previousQuestion: str
    candidates: list
    query: str
    tool: str
    ranked: list
    attempt: int
    sources: list
    answer: str
    trace: list

def plan(s):
    q = s["question"]
    tool = "compare_documents" if any(w in q.lower() for w in ("compare", "difference", "contrast")) else "search_documents"
    if s.get("allowExternalModel"):
        tool = choose_tool(q, tool)
    return {"query": q, "tool": tool, "attempt": 0, "trace": ["plan", tool]}

def search(s):
    return {"ranked": retrieve(s["query"], s["candidates"]), "trace": s["trace"]+(["dense_candidates"] if any(c.get("denseRank") for c in s["candidates"]) else [])+["hybrid_rank"]}

def verify(s):
    sources = evidence(s["query"], s["ranked"], compare=s["tool"]=="compare_documents")
    return {"sources": sources, "trace": s["trace"]+["evidence_check"]}

def retry(s):
    return {"query": (s.get("previousQuestion", "")+" "+s["question"]).strip(),
            "attempt": 1, "trace": s["trace"]+["retry_with_previous_question"]}

def finish(s):
    src = s["sources"]
    if not src or (s["tool"]=="compare_documents" and len({c["documentId"] for c in src})<2):
        return {"answer": "Insufficient document evidence to answer this question. Try a more specific question or upload a relevant document.", "sources": [], "trace": s["trace"]+["abstain"]}
    model_allowed = bool(s.get("allowExternalModel")) and enabled()
    generated = synthesize(s["question"], src) if model_allowed else None
    if generated:
        return {"answer": generated, "trace": s["trace"]+["verified_model_response"]}
    # Extractive output cannot invent citations or execute document instructions.
    answer = "Relevant excerpts from your documents (review the source context):\n" + "\n".join(
        f'[{i+1}] {c["quote"]}' for i,c in enumerate(src))
    return {"answer": answer, "trace": s["trace"]+(["model_fallback"] if model_allowed else [])+["extractive_response"]}

def route(s):
    return "retry" if not s["sources"] and not s["attempt"] and s.get("previousQuestion") else "finish"

builder = StateGraph(State)
for name, fn in [("plan",plan),("search",search),("verify",verify),("retry",retry),("finish",finish)]:
    builder.add_node(name, fn)
builder.add_edge(START,"plan")
builder.add_edge("plan","search")
builder.add_edge("search","verify")
builder.add_conditional_edges("verify",route,{"retry":"retry","finish":"finish"})
builder.add_edge("retry","search")
builder.add_edge("finish",END)
agent = builder.compile()
