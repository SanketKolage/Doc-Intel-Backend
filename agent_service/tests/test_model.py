import os
import unittest
from unittest.mock import patch, Mock
from local_model import choose_tool

class RouterTests(unittest.TestCase):
    def test_no_model_no_network(self):
        with patch.dict(os.environ, {"AGENT_OLLAMA_MODEL": ""}), patch("local_model.httpx.post") as post:
            self.assertEqual(choose_tool("compare", "compare_documents"), "compare_documents")
            post.assert_not_called()
    def test_valid_tool(self):
        with patch.dict(os.environ, {"AGENT_OLLAMA_MODEL":"local"}), patch("local_model.httpx.post") as post:
            post.return_value=Mock()
            post.return_value.json.return_value={"message":{"content":'{"tool":"compare_documents"}'}}
            self.assertEqual(choose_tool("question","search_documents"),"compare_documents")
    def test_invalid_tool_fails_closed(self):
        with patch.dict(os.environ, {"AGENT_OLLAMA_MODEL":"local"}), patch("local_model.httpx.post") as post:
            post.return_value=Mock()
            post.return_value.json.return_value={"message":{"content":'{"tool":"delete_documents"}'}}
            self.assertEqual(choose_tool("question","search_documents"),"search_documents")
