import unittest
from decidekit import SystemOneClient, SystemOneError


class MockTransport:
    def __init__(self, response):
        self.response = response
        self.calls = []

    def __call__(self, url, payload, headers, timeout):
        self.calls.append((url, payload, headers, timeout))
        if isinstance(self.response, Exception):
            raise self.response
        return self.response


def answer_for(question):
    kind = question["type"]
    if kind == "choice":
        first = next(iter(question["criteria"]))
        return {"type": "choice", "choice": first, "probabilities": {first: 0.75}, "confidence": 0.75}
    if kind == "noul":
        return {"type": "noul", "noul": 0.8}
    return {"type": "score", "score": 1, "probabilities": {"0": 0.2, "1": 0.8}}


class ClientTests(unittest.TestCase):
    def test_all_types_and_wire_shape(self):
        def transport(url, payload, headers, timeout):
            self.assertEqual(headers["Authorization"], "Bearer dummy")
            return {"id": "decision-1", "model": "any-model", "answers": {key: answer_for(value) for key, value in payload["questions"].items()}}
        client = SystemOneClient("https://example.test/v1/systemone", "any-model", token="dummy", transport=transport)
        result = client.decide("state", {
            "choice": {"type": "choice", "criteria": {"a": "A", "b": "B"}},
            "flag": {"type": "noul", "true_id": "auto", "false_id": "pinned"},
            "limit": {"type": "score", "options": ["100", "500"], "criteria": ["100 rows", "500 rows"]},
        })
        self.assertEqual(result["answers"]["choice"]["optionId"], "a")
        self.assertEqual(result["answers"]["flag"]["optionId"], "auto")
        self.assertEqual(result["answers"]["flag"]["probabilities"], {"auto": 0.8, "pinned": 0.19999999999999996})
        self.assertEqual(result["answers"]["limit"]["optionId"], "500")
        self.assertEqual(result["answers"]["limit"]["probabilities"]["500"], 0.8)

    def test_score_options_and_noul_ids_stay_out_of_wire(self):
        transport = MockTransport({"answers": {}})
        client = SystemOneClient("https://example.test/v1/systemone", "any-model", transport=transport)
        with self.assertRaises(SystemOneError):
            client.decide("state", {"limit": {"type": "score", "options": ["100"], "criteria": ["100"]}})
        payload = transport.calls[0][1]
        self.assertNotIn("options", payload["questions"]["limit"])

    def test_invalid_choice_is_rejected(self):
        transport = MockTransport({"answers": {"q": {"type": "choice", "choice": "invalid"}}})
        client = SystemOneClient("https://example.test/v1/systemone", "any-model", transport=transport)
        with self.assertRaises(SystemOneError) as error:
            client.decide("state", {"q": {"type": "choice", "criteria": {"valid": "Valid"}}})
        self.assertEqual(error.exception.status, 502)

    def test_capabilities_accepts_decisions(self):
        transport = MockTransport({"data": [{"id": "any-model", "capabilities": ["decisions"]}]})
        client = SystemOneClient("https://example.test/v1/systemone", "any-model", transport=transport)
        self.assertTrue(client.capabilities()["available"])

    def test_custom_headers_and_transport_support_any_gateway(self):
        transport = MockTransport({"data": []})
        client = SystemOneClient("https://gateway.test/custom/decisions", "any-model", headers={"X-Tenant": "example"}, transport=transport)
        client.capabilities()
        self.assertEqual(transport.calls[0][2]["X-Tenant"], "example")


if __name__ == "__main__":
    unittest.main()
