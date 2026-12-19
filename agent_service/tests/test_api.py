import os
import unittest
from fastapi.testclient import TestClient
from main import app

class ApiTests(unittest.TestCase):
    def setUp(self):
        os.environ["AGENT_SECRET"]="x"*32
        self.client=TestClient(app)
        self.headers={"x-agent-secret":"x"*32}
    def test_auth(self):
        self.assertEqual(self.client.post("/answer",json={"question":"x","candidates":[]}).status_code,401)
    def test_answer_and_citation(self):
        payload={"question":"material receipt","candidates":[{"chunkId":"1","documentId":"d","documentName":"ERP","chunkIndex":3,"text":"Material receipt requires approval."}]}
        r=self.client.post("/answer",json=payload,headers=self.headers)
        self.assertEqual(r.status_code,200)
        self.assertEqual(r.json()["sources"][0]["chunkIndex"],3)
        self.assertIn("[1]",r.json()["answer"])
    def test_abstain(self):
        r=self.client.post("/answer",json={"question":"unknown","candidates":[]},headers=self.headers)
        self.assertEqual(r.json()["sources"],[])
    def test_retry(self):
        r=self.client.post("/answer",json={"question":"what about it","previousQuestion":"material receipt","candidates":[{"chunkId":"1","documentId":"d","documentName":"ERP","chunkIndex":0,"text":"Material receipt requires approval."}]},headers=self.headers)
        self.assertIn("retry_with_previous_question",r.json()["trace"])

    def test_page_citation(self):
        payload={"question":"material receipt","candidates":[{"chunkId":"1","documentId":"d","documentName":"ERP","chunkIndex":3,"page":7,"text":"Material receipt requires approval."}]}
        r=self.client.post("/answer",json=payload,headers=self.headers)
        self.assertEqual(r.status_code,200)
        self.assertEqual(r.json()["sources"][0]["page"],7)
