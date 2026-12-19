"""Small synthetic evaluation, not a real-corpus performance claim."""
import json
from graph import agent

def c(i, text):
    return {"chunkId":str(i),"documentId":str(i),"documentName":"ERP manual "+str(i),"chunkIndex":0,"text":text}

CORPUS=[c(1,"Material receipt requires an approved purchase order."),c(2,"Excess quantity requires supervisor approval."),c(3,"Payroll is processed monthly."),c(4,"Purchase order cancellation requires manager approval.")]
CASES=[("material receipt",{1}),("excess quantity",{2}),("payroll",{3}),("cancellation",{4}),("unicorn",set()),("compare purchase order",{1,4})]
def run():
    hit=0
    citations=0
    total_citations=0
    for question, expected in CASES:
        out=agent.invoke({"question":question,"candidates":CORPUS})
        ids={int(s["chunkId"]) for s in out["sources"]}
        hit+=int(expected.issubset(ids) if expected else not ids)
        for s in out["sources"]:
            total_citations+=1
            citations+=int(s["quote"] in CORPUS[int(s["chunkId"])-1]["text"])
    metrics={"cases":len(CASES),"expected_evidence_case_passes":hit,"exact_quote_citations":citations,"citations":total_citations}
    print(json.dumps(metrics))
    assert hit==len(CASES) and citations==total_citations
if __name__=="__main__":
    run()
