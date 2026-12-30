"""Small SystemOne/Jev client. No provider-specific URLs or credentials."""
import json
import urllib.error
import urllib.request


class SystemOneError(Exception):
    def __init__(self, message, status=500):
        super().__init__(message)
        self.status = status


class SystemOneClient:
    def __init__(self, endpoint, model, token=None, headers=None, timeout=20, transport=None):
        if not endpoint or not model:
            raise ValueError("endpoint and model are required")
        self.endpoint = endpoint
        self.model = model
        self.token = token
        self.headers = dict(headers or {})
        self.timeout = timeout
        self.transport = transport

    def _headers(self, payload=None):
        headers = {"Accept": "application/json", **self.headers}
        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"
        if payload is not None:
            headers["Content-Type"] = "application/json"
        return headers

    def _request(self, url, payload=None):
        headers = self._headers(payload)
        if self.transport:
            return self.transport(url, payload, headers, self.timeout)
        data = None if payload is None else json.dumps(payload).encode()
        request = urllib.request.Request(url, data=data, headers=headers)
        try:
            with urllib.request.urlopen(request, timeout=self.timeout) as response:
                return json.load(response)
        except urllib.error.HTTPError as error:
            detail = error.read(500).decode("utf-8", errors="replace")
            raise SystemOneError(f"SystemOne endpoint returned HTTP {error.code}: {detail}", error.code) from error
        except Exception as error:
            raise SystemOneError(f"SystemOne endpoint is unavailable: {error}", 503) from error

    def capabilities(self):
        base = self.endpoint.split("/v1/", 1)[0].rstrip("/")
        try:
            catalog = self._request(base + "/v1/models")
            models = catalog.get("data", catalog.get("models", [])) if isinstance(catalog, dict) else catalog
            match = next((item for item in models if item.get("id") == self.model), None)
            capabilities = match.get("capabilities", []) if match else []
            available = bool(match and any(name in capabilities for name in ["decisions", "systemone", "jev"]))
            return {"available": available, "model": self.model, "capabilities": capabilities,
                    "reason": None if available else "Model does not advertise decisions, systemone, or jev."}
        except SystemOneError as error:
            return {"available": False, "model": self.model, "capabilities": [], "reason": str(error)}

    def decide(self, state, questions):
        wire = {}
        for question_id, question in questions.items():
            item = dict(question)
            if item.get("type") == "score":
                item.pop("options", None)
            if item.get("type") == "noul":
                item.pop("true_id", None)
                item.pop("false_id", None)
            wire[question_id] = item
        response = self._request(self.endpoint, {"model": self.model, "state": state, "questions": wire})
        if not isinstance(response, dict):
            raise SystemOneError("SystemOne response must be a JSON object", 502)
        answers = response.get("answers")
        if not isinstance(answers, dict):
            raise SystemOneError("SystemOne response is missing answers", 502)
        normalized = {}
        for question_id, question in questions.items():
            answer = answers.get(question_id)
            kind = question.get("type")
            if not isinstance(answer, dict) or answer.get("type") != kind:
                raise SystemOneError(f"Invalid answer for {question_id}", 502)
            if kind == "choice":
                criteria = question.get("criteria", {})
                choice = answer.get("choice")
                if choice not in criteria:
                    raise SystemOneError(f"Invalid choice for {question_id}: {choice}", 502)
                probabilities = answer.get("probabilities", {})
                if any(option not in criteria for option in probabilities):
                    raise SystemOneError(f"Unknown probability option for {question_id}", 502)
                normalized[question_id] = {"kind": kind, "optionId": choice, "probabilities": probabilities,
                                           "confidence": answer.get("confidence")}
            elif kind == "noul":
                value = answer.get("noul")
                if not isinstance(value, (int, float)) or not 0 <= value <= 1:
                    raise SystemOneError(f"Invalid noul for {question_id}", 502)
                true_id = question.get("true_id", "true")
                false_id = question.get("false_id", "false")
                normalized[question_id] = {"kind": kind, "value": value,
                                           "optionId": true_id if value >= 0.5 else false_id,
                                           "probabilities": {true_id: value, false_id: 1 - value}}
            elif kind == "score":
                options = question.get("options") or []
                value = answer.get("score")
                if not options or not isinstance(value, (int, float)):
                    raise SystemOneError(f"Invalid score for {question_id}", 502)
                index = max(0, min(len(options) - 1, round(value)))
                probabilities = answer.get("probabilities", {})
                normalized[question_id] = {"kind": kind, "optionId": options[index], "score": value,
                                           "probabilities": {options[int(key)]: probability for key, probability in probabilities.items()
                                                             if str(key).isdigit() and int(key) < len(options)}}
            else:
                raise SystemOneError(f"Unsupported question type: {kind}", 502)
        return {"model": response.get("model", self.model), "provider": response.get("provider"),
                "requestId": response.get("id"), "answers": normalized}
