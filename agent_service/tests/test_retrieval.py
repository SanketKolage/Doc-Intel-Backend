import unittest
from retrieval import retrieve, evidence

def candidate(i, text, rank=None):
    return dict(chunkId=str(i), documentId=str(i), documentName=f"manual {i}", chunkIndex=0, text=text,denseRank=rank)

class RetrievalTests(unittest.TestCase):
    def test_grounding(self):
        c = [candidate(1,"Material receipt requires a purchase order."),candidate(2,"Payroll rules.")]
        ranked = retrieve("material receipt",c)
        self.assertEqual(ranked[0]["chunkId"],"1")
        self.assertEqual(evidence("material receipt",ranked)[0]["quote"],c[0]["text"])
    def test_abstain(self):
        self.assertEqual(retrieve("unicorn",[candidate(1,"Payroll rules.")]),[])
    def test_dense_union(self):
        self.assertEqual(len(retrieve("material receipt",[candidate(1,"Goods received",1),candidate(2,"Material receipt") ])),2)
    def test_no_unsupported_dense_evidence(self):
        self.assertEqual(evidence("material receipt",[candidate(1,"Unrelated",1)]),[])
    def test_comparison(self):
        c=[candidate(1,"Purchase order approved."),candidate(2,"Purchase order rejected.")]
        self.assertEqual(len(evidence("purchase order",retrieve("purchase order",c),compare=True)),2)
