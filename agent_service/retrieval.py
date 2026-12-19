"""Bounded, deterministic retrieval and evidence selection; no paid API calls."""
import math
import re
from collections import Counter

STOP = set("a an the is are of for and or in to on what how which does do it this that with please compare summarize tell me".split())

def terms(text):
    return [t for t in re.findall(r"\w+", text.casefold()) if t not in STOP]

def retrieve(question, candidates, limit=8):
    q = set(terms(question))
    if not q or not candidates:
        return []
    counts = [Counter(terms(c["text"])) for c in candidates]
    avg = sum(map(lambda x: sum(x.values()), counts)) / len(counts) or 1
    df = {t: sum(t in c for c in counts) for t in q}
    def bm25(c):
        length = sum(c.values())
        return sum(math.log(1+(len(counts)-df[t]+.5)/(df[t]+.5)) *
                   c[t]*2.2/(c[t]+1.2*(.25+.75*length/avg)) for t in q if c[t])
    lexical = sorted(zip(candidates, counts), key=lambda pair: bm25(pair[1]), reverse=True)
    scores = {}
    for i, (c, counts_) in enumerate(lexical):
        if bm25(counts_) > 0:
            scores[c["chunkId"]] = 1/(60+i+1)
    dense = sorted((c for c in candidates if c.get("denseRank") is not None), key=lambda c: c["denseRank"])
    for c in dense:
        scores[c["chunkId"]] = scores.get(c["chunkId"], 0) + 1/(60+c["denseRank"])
    ranked = [c for c in candidates if c["chunkId"] in scores]
    # Local second-stage reranking: coverage, exact phrase, then RRF.
    def rank(c):
        text = c["text"].casefold()
        coverage = len(q & set(terms(text))) / len(q)
        return (coverage, question.casefold() in text, scores[c["chunkId"]])
    return sorted(ranked, key=rank, reverse=True)[:limit]

def evidence(question, ranked, limit=5, compare=False):
    q = set(terms(question))
    results = []
    seen = set()
    for c in ranked:
        sentences = re.split(r"(?<=[.!?])\s+|\n+", c["text"])
        matches = sorted(sentences, key=lambda s: len(q & set(terms(s))), reverse=True)
        if not matches or not (q & set(terms(matches[0]))):
            continue
        quote = matches[0].strip()[:750]
        if not quote or quote in seen:
            continue
        seen.add(quote)
        results.append({**c, "quote": quote})
    if compare:
        unique = {}
        for c in results:
            unique.setdefault(c["documentId"], c)
        results = list(unique.values()) + [c for c in results if c not in unique.values()]
    return results[:limit]
