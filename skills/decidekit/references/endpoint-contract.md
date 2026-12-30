# Endpoint contract reference

## Request

```json
{
  "model": "any-model-id",
  "state": {"intent": "Show pending spend", "answers": {}, "options": []},
  "questions": {
    "goal": {
      "type": "choice",
      "instructions": "What should we analyze?",
      "criteria": {"spend": "SUM(spent)", "status": "COUNT(*)"}
    }
  }
}
```

Use the endpoint provider's authentication requirements. This library supports bearer tokens, custom headers, and an injectable transport. It never logs credentials.

## Choice

Response answer:

```json
{
  "type": "choice",
  "choice": "spend",
  "probabilities": {"spend": 0.86, "status": 0.14},
  "confidence": 0.86
}
```

The selected ID and every probability key must exist in `criteria`.

## Noul

Request may include local `true_id` and `false_id`; these are removed before sending. Response:

```json
{"type": "noul", "noul": 0.8}
```

The value must be in `[0,1]`. The library maps it to the configured true/false IDs and probabilities.

## Score

Request includes local `options` for ID mapping and provider-compatible `criteria`; local `options` is removed before sending. Response:

```json
{
  "type": "score",
  "score": 1,
  "probabilities": {"0": 0.2, "1": 0.8}
}
```

The expected level is clamped to the available option indexes. Digit probability keys map back to those IDs.

## Capabilities and errors

`/v1/models` is optional. Accepted capability labels are `decisions`, `systemone`, and `jev`. Direct decisions do not depend on catalog discovery. HTTP errors, malformed JSON, missing answers, wrong types, unknown options, and invalid probabilities are rejected with `SystemOneError` and an HTTP-like status where available.
