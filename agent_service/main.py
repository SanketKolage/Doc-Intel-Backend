import os
import hmac
import logging
import time
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field, ConfigDict
from graph import agent
from hosted_model import enabled

app = FastAPI(title="Doc Intel Agent", docs_url=None, redoc_url=None, openapi_url=None)

class Candidate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    chunkId: str = Field(max_length=100)
    documentId: str = Field(max_length=100)
    documentName: str = Field(max_length=512)
    chunkIndex: int = Field(ge=0)
    page: int | None = Field(default=None, ge=1)
    text: str = Field(max_length=6000)
    denseRank: int | None = Field(default=None, ge=1, le=100)

class Request(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question: str = Field(min_length=1, max_length=4000)
    previousQuestion: str = Field(default="", max_length=4000)
    allowExternalModel: bool = False
    candidates: list[Candidate] = Field(max_length=100)

@app.get("/health")
def health():
    return {"ok": True, "configured": len(os.getenv("AGENT_SECRET",""))>=32, "freeModelConfigured": enabled()}

@app.post("/answer")
def answer(body: Request, x_agent_secret: str = Header(default="")):
    secret = os.getenv("AGENT_SECRET", "")
    if len(secret)<32 or not hmac.compare_digest(secret.encode(), x_agent_secret.encode()):
        raise HTTPException(401, "Unauthorized")
    start = time.monotonic()
    result = agent.invoke({"question": body.question, "previousQuestion": body.previousQuestion,
                           "allowExternalModel": body.allowExternalModel, "candidates": [c.model_dump() for c in body.candidates]}, config={"recursion_limit": 12})
    logging.getLogger("docintel").warning("agent duration_ms=%d sources=%d steps=%s",
        (time.monotonic()-start)*1000, len(result["sources"]), ",".join(result["trace"]))
    return {"answer": result["answer"], "sources": [
        {"documentName": c["documentName"], "documentId": c["documentId"], "chunkIndex": c["chunkIndex"],
         **({"page": c["page"]} if c.get("page") else {}), "excerpt": c["quote"], "relevanceScore": 0} for c in result["sources"]], "trace": result["trace"]}
