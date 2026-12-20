import os
import unittest
from unittest.mock import patch, Mock
from hosted_model import choose_tool, synthesize, enabled, request_json

CONFIG={"AGENT_EXTERNAL_MODEL_ENABLED":"true","AGENT_OPENROUTER_API_KEY":"test","AGENT_OPENROUTER_MODEL":"test/model:free"}
class RouterTests(unittest.TestCase):
    def test_default_no_network(self):
        with patch.dict(os.environ, {"AGENT_EXTERNAL_MODEL_ENABLED":"false"}), patch("hosted_model.httpx.post") as post:
            self.assertEqual(choose_tool("compare","compare_documents"),"compare_documents")
            post.assert_not_called()
    def test_paid_model_rejected(self):
        with patch.dict(os.environ, {**CONFIG,"AGENT_OPENROUTER_MODEL":"paid"}):
            self.assertFalse(enabled())
    def test_valid_tool(self):
        with patch("hosted_model.request_json", return_value={"tool":"compare_documents"}):
            self.assertEqual(choose_tool("question","search_documents"),"compare_documents")
    def test_invalid_tool_fails_closed(self):
        with patch("hosted_model.request_json", return_value={"tool":"delete_documents"}):
            self.assertEqual(choose_tool("question","search_documents"),"search_documents")
    def test_verified_claim(self):
        with patch.dict(os.environ, CONFIG), patch("hosted_model.request_json",side_effect=[{"claims":[{"text":"Approval is required.","sources":[1]}]},{"supported":[True]}]):
            self.assertEqual(synthesize("approval?",[{"quote":"Approval is required."}]),"Approval is required. [1]")
    def test_bad_reference(self):
        with patch.dict(os.environ, CONFIG), patch("hosted_model.request_json",return_value={"claims":[{"text":"Approval is required.","sources":[2]}]}):
            self.assertIsNone(synthesize("approval?",[{"quote":"Approval is required."}]))
    def test_verifier_rejects(self):
        with patch.dict(os.environ, CONFIG), patch("hosted_model.request_json",side_effect=[{"claims":[{"text":"Approval is unnecessary.","sources":[1]}]},{"supported":[False]}]):
            self.assertIsNone(synthesize("approval?",[{"quote":"Approval is required."}]))
    def test_invented_number_rejected(self):
        with patch.dict(os.environ, CONFIG), patch("hosted_model.request_json",return_value={"claims":[{"text":"Pay 900 dollars.","sources":[1]}]}):
            self.assertIsNone(synthesize("payment?",[{"quote":"Pay 100 dollars."}]))


    def test_provider_has_zero_price_ceiling(self):
        response=Mock(status_code=200)
        response.json.return_value={"choices":[{"message":{"content":"{\"tool\":\"search_documents\"}"}}]}
        with patch.dict(os.environ,CONFIG),patch("hosted_model.httpx.post",return_value=response) as post:
            self.assertEqual(request_json("choose",{}),{"tool":"search_documents"})
            body=post.call_args.kwargs["json"]
            self.assertEqual(body["provider"]["max_price"],{"prompt":0,"completion":0})
            self.assertEqual(body["provider"]["data_collection"],"deny")
            self.assertTrue(body["provider"]["require_parameters"])
