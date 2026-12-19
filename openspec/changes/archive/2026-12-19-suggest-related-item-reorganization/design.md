# Design

## Context

See proposal.md and the delta. This change builds on `guided-box-reorganization`, which provides the single active reorganization plan per warehouse, Administrator-only endpoints, step validation and the guide. `Item` stores name, description, aliases and tags; `Box` stores `kind`, `is_inbound` and `physical_location`. Search already normalises text (case and accents) through `build_search_document`. `Item.physical_location` is not used because `remove-item-physical-location` retires it.

## Goals / Non-Goals

**Goals:** auditable, stable suggestions; low-effort destinations; reuse of the plan model and guide.

**Non-Goals:** learning actual co-use, LLM inference, capacity modelling, global packing optimisation, medication items, creating new boxes from a suggestion (use Dividir caja), persisting suggestions.

## Decisions

1. **Signals and scoring.** For active normal items of one warehouse, tokenise with the search normalisation plus light Spanish singularisation (`brochas` → `brocha`). Weights: shared tag 3, distinctive name token 3, alias token 2, description token 1, task-vocabulary association 2, same box `physical_location` 0.5. Tokens present in more than 10 % of items are discarded as common. A pair requires at least one content signal; location alone never qualifies. Confidence: «Alta» for a pair score ≥ 6, «Media» for ≥ 3; lower pairs are dropped. Alternatives: LLM (opaque, external dependency), tag overlap only (misses complementary tools).

2. **Task vocabulary.** A versioned JSON file in the backend with small groups of Spanish terms (pintura, brocha, rodillo, cinta de enmascarar…), reviewed in code review and covered by fixture tests. Its version is returned in the response for traceability.

3. **Bounded computation.** Build an inverted index token → items, generate candidate pairs only through shared non-common tokens, cap candidates per item at 50, then form groups by connected components over Media+ edges, splitting groups above 30 items by keeping the highest-scoring members around the strongest seed. Rank groups by total score, then by fewer transfers, then by stable ids; return the top 10. Benchmark: 5.000 items fixture in PostgreSQL, p95 < 2 s.

4. **Destination.** Among normal, active, non-inbound boxes containing group items, pick the one minimising transfers, then distinct source boxes, then whose box path is shortest, then id. Groups where no box holds two or more members still get the box holding the highest-scoring member, provided it is not the inbound box; if all members are in the inbound box, the group is not suggested.

5. **API.** `GET /warehouses/{id}/reorganization/suggestions` (Administrator) returns groups with items, current boxes, destination, evidence terms per item, confidence, transfers, boxes to open and vocabulary version; not cached by the service worker. `POST .../reorganization/plans` with `source: suggestion`, the chosen items, destination and each item's version reuses A's plan creation; version or box mismatches return 409 and the client refetches suggestions. An existing active plan returns 409 with its id.

6. **UI.** «Organizar» opens a screen with the suggestions list and a «Dividir caja» entry. Desktop: list and detail side by side. Mobile: list, then detail with signal chips, items with exclude toggles, destination selector and an accept action above the bottom navigation; at 320×640 actions stay in the scroll flow. After acceptance the A guide opens.

## Risks / Trade-offs

- [Sparse metadata gives no suggestions] → explanatory empty state and Dividir caja.
- [Vocabulary or weights produce odd groups] → evidence shown, conservative thresholds, human review before any plan.
- [Thresholds need tuning] → constants centralised and covered by fixture tests; tuning does not change the API.
- [Large warehouses] → inverted index, candidate caps and benchmark.

## Migration Plan

No new tables: suggestions are computed on demand and plans use A's tables. Deploy backend before the frontend entry. Rollback hides the suggestions screen; Organizar falls back to Dividir caja.
