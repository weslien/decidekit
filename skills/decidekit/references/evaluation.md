# Evaluation reference

A successful demo is not a reliability claim. Build a representative set of intents, schemas, and edge cases before production.

## Correctness

- Valid-option coverage and invalid-option rejection.
- Suggestion acceptance and manual override rate by step.
- Backtrack rate and correction reasons.
- Pipeline compile success and execution success by path.
- Behavior for single-option steps, no-valid-path steps, and stale schemas.
- Completion idempotency and recovery after interruption.

## Model quality

- Confidence calibration and performance on ambiguous intents.
- Quality of alternatives, not only the top option.
- Anchoring: whether displaying probabilities changes user choices inappropriately.
- Performance across locales, verbose intents, and incomplete context.

## Operations

- p50/p95/p99 latency and timeout rate.
- Availability and behavior during provider outages.
- Cost per completed interview and per accepted suggestion.
- Session-storage recovery and duplicate-side-effect prevention.

## Safety and comprehension

- No credentials or unapproved raw rows in decision state.
- Clear model/source attribution and explicit confirmation.
- Auto-answer rate by step and threshold, human-fallback rate, false automation found in review, and audit-record completeness. Thresholds alone are not calibration evidence.
- Users can explain why an option was selected and how to reverse it.
- Accessibility of option cards, tables, focus order, and mobile layouts.
