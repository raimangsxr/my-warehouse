import json
import re
from collections import Counter
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, replace
from functools import lru_cache
from importlib.resources import files
from typing import Literal, Protocol

from app.services.search import normalize_search_text

_TOKEN_PATTERN = re.compile(r"[a-zñ0-9]+")
_VOWELS = frozenset("aeiou")


@dataclass(frozen=True)
class TaskVocabulary:
    version: str
    tasks: dict[str, frozenset[str]]


class SuggestionItem(Protocol):
    id: str
    box_id: str
    name: str
    description: str | None
    aliases: list[str] | None
    tags: list[str] | None


class DestinationBox(Protocol):
    id: str
    parent_box_id: str | None
    kind: str
    is_inbound: bool
    deleted_at: object | None


@dataclass(frozen=True)
class AffinitySuggestion:
    item_ids: tuple[str, ...]
    confidence: Literal["Alta", "Media"]
    total_score: float
    evidence_by_item: Mapping[str, tuple[str, ...]]
    item_scores: Mapping[str, float]
    destination_box_id: str | None = None
    transfers: int = 0
    boxes_to_open: int = 0


@dataclass(frozen=True)
class _ItemFeatures:
    item_id: str
    fields: Mapping[str, frozenset[str]]
    tokens: frozenset[str]
    task_ids: frozenset[str]
    location_key: str | None


@dataclass(frozen=True)
class _PairScore:
    score: float
    content_score: float
    evidence: tuple[str, ...]


@lru_cache(maxsize=1)
def load_task_vocabulary() -> TaskVocabulary:
    resource = files("app.data").joinpath("task_vocabulary_v1.json")
    payload = json.loads(resource.read_text(encoding="utf-8"))
    version = payload.get("version")
    raw_tasks = payload.get("tasks")
    if not isinstance(version, str) or not version or not isinstance(raw_tasks, dict):
        raise ValueError("Invalid task vocabulary format")

    tasks: dict[str, frozenset[str]] = {}
    for task, terms in raw_tasks.items():
        if not isinstance(task, str) or not isinstance(terms, list):
            raise TypeError("Invalid task vocabulary entry")
        tokens = frozenset(token for term in terms for token in tokenize_text(term))
        if tokens:
            tasks[task] = tokens
    return TaskVocabulary(version=version, tasks=tasks)


def singularize_spanish_token(token: str) -> str:
    """Apply conservative suffix rules for common Spanish plurals."""
    if len(token) < 5:
        return token
    if token.endswith("ces"):
        return f"{token[:-3]}z"
    if token.endswith(("ches", "gues", "ques", "bles")):
        return token[:-1]
    if token.endswith("es") and len(token) > 5:
        return token[:-2]
    if token.endswith("s") and token[-2] in _VOWELS:
        return token[:-1]
    return token


def tokenize_text(value: str | None) -> frozenset[str]:
    if not value:
        return frozenset()
    normalized = normalize_search_text(value)
    return frozenset(
        singularize_spanish_token(token)
        for token in _TOKEN_PATTERN.findall(normalized)
        if token
    )


def find_common_tokens(
    documents: Iterable[Iterable[str]], *, max_share: float = 0.1
) -> frozenset[str]:
    """Return tokens present in more than max_share of documents."""
    document_tokens = [set(document) for document in documents]
    if not document_tokens:
        return frozenset()
    counts = Counter(token for document in document_tokens for token in document)
    total = len(document_tokens)
    return frozenset(token for token, count in counts.items() if count / total > max_share)


def build_affinity_suggestions(
    items: Sequence[SuggestionItem],
    box_locations: Mapping[str, str | None],
    *,
    limit: int | None = 10,
) -> list[AffinitySuggestion]:
    """Build deterministic item groups from shared content signals."""
    ordered_items = sorted(items, key=lambda item: item.id)
    if len(ordered_items) < 2:
        return []

    raw_fields_by_id = {
        item.id: {
            "name": tokenize_text(item.name),
            "alias": frozenset(token for alias in (item.aliases or []) for token in tokenize_text(alias)),
            "description": tokenize_text(item.description),
            "tag": frozenset(token for tag in (item.tags or []) for token in tokenize_text(tag)),
        }
        for item in ordered_items
    }
    common_tokens = find_common_tokens(
        (token for field_tokens in fields.values() for token in field_tokens)
        for fields in raw_fields_by_id.values()
    )
    vocabulary = load_task_vocabulary()
    features_by_id: dict[str, _ItemFeatures] = {}
    for item in ordered_items:
        fields = {
            field_name: frozenset(tokens - common_tokens)
            for field_name, tokens in raw_fields_by_id[item.id].items()
        }
        tokens = frozenset(token for field_tokens in fields.values() for token in field_tokens)
        task_ids = frozenset(
            task_id
            for task_id, task_tokens in vocabulary.tasks.items()
            if tokens.intersection(task_tokens)
        )
        location = box_locations.get(item.box_id)
        location_key = " ".join(normalize_search_text(location or "").split()) or None
        features_by_id[item.id] = _ItemFeatures(
            item_id=item.id,
            fields=fields,
            tokens=tokens,
            task_ids=task_ids,
            location_key=location_key,
        )

    inverted_index: dict[str, list[str]] = {}
    for item_id, features in features_by_id.items():
        for token in features.tokens:
            inverted_index.setdefault(token, []).append(item_id)
    for item_ids in inverted_index.values():
        item_ids.sort()

    pair_scores: dict[tuple[str, str], _PairScore] = {}

    def score_for(left_id: str, right_id: str) -> _PairScore:
        pair_id = (left_id, right_id) if left_id < right_id else (right_id, left_id)
        if pair_id not in pair_scores:
            pair_scores[pair_id] = _score_pair(
                features_by_id[pair_id[0]], features_by_id[pair_id[1]]
            )
        return pair_scores[pair_id]

    proposed_pairs: set[tuple[str, str]] = set()
    for item_id, features in features_by_id.items():
        neighbors: set[str] = set()
        for token in features.tokens:
            neighbors.update(inverted_index[token])
        neighbors.discard(item_id)
        ranked_neighbors: list[tuple[float, str]] = []
        for neighbor_id in neighbors:
            pair_score = score_for(item_id, neighbor_id)
            if pair_score.content_score > 0 and pair_score.score >= 3:
                ranked_neighbors.append((-pair_score.score, neighbor_id))
        ranked_neighbors.sort()
        ranked_neighbors = ranked_neighbors[:50]
        for _negative_score, neighbor_id in ranked_neighbors:
            proposed_pairs.add(
                (item_id, neighbor_id) if item_id < neighbor_id else (neighbor_id, item_id)
            )

    candidate_pairs = sorted(
        proposed_pairs,
        key=lambda pair_id: (-score_for(*pair_id).score, pair_id[0], pair_id[1]),
    )
    neighbor_counts: Counter[str] = Counter()
    edges: dict[tuple[str, str], _PairScore] = {}
    for pair_id in candidate_pairs:
        left_id, right_id = pair_id
        if neighbor_counts[left_id] >= 50 or neighbor_counts[right_id] >= 50:
            continue
        edges[pair_id] = score_for(left_id, right_id)
        neighbor_counts[left_id] += 1
        neighbor_counts[right_id] += 1

    groups = _build_groups(features_by_id, edges)
    groups.sort(key=lambda group: (-group.total_score, group.item_ids))
    return groups if limit is None else groups[: max(0, limit)]


def select_suggestion_destinations(
    suggestions: Sequence[AffinitySuggestion],
    items_by_id: Mapping[str, SuggestionItem],
    boxes_by_id: Mapping[str, DestinationBox],
    *,
    limit: int = 10,
) -> list[AffinitySuggestion]:
    """Attach the lowest-effort valid destination and rank the final suggestions."""
    with_destinations = [
        candidate
        for suggestion in suggestions
        if (candidate := _select_suggestion_destination(suggestion, items_by_id, boxes_by_id))
        is not None
    ]
    with_destinations.sort(
        key=lambda suggestion: (
            -suggestion.total_score,
            suggestion.transfers,
            suggestion.item_ids,
        )
    )
    return with_destinations[: max(0, limit)]


def _select_suggestion_destination(
    suggestion: AffinitySuggestion,
    items_by_id: Mapping[str, SuggestionItem],
    boxes_by_id: Mapping[str, DestinationBox],
) -> AffinitySuggestion | None:
    items = [items_by_id.get(item_id) for item_id in suggestion.item_ids]
    if any(item is None for item in items):
        return None
    items = [item for item in items if item is not None]
    items_by_box: dict[str, list[SuggestionItem]] = {}
    for item in items:
        items_by_box.setdefault(item.box_id, []).append(item)

    eligible_box_ids = {
        box_id
        for box_id in items_by_box
        if (box := boxes_by_id.get(box_id)) is not None
        and box.deleted_at is None
        and box.kind == "normal"
        and not box.is_inbound
    }
    if not eligible_box_ids:
        return None

    consolidation_candidates = [
        box_id for box_id in eligible_box_ids if len(items_by_box[box_id]) >= 2
    ]
    if consolidation_candidates:
        destination_box_id = min(
            consolidation_candidates,
            key=lambda box_id: (
                sum(item.box_id != box_id for item in items),
                len({item.box_id for item in items if item.box_id != box_id}),
                _box_path_length(boxes_by_id, box_id),
                box_id,
            ),
        )
    else:
        destination_item = min(
            (item for item in items if item.box_id in eligible_box_ids),
            key=lambda item: (-suggestion.item_scores.get(item.id, 0), item.id),
        )
        destination_box_id = destination_item.box_id

    moved_items = [item for item in items if item.box_id != destination_box_id]
    return replace(
        suggestion,
        destination_box_id=destination_box_id,
        transfers=len(moved_items),
        boxes_to_open=len({item.box_id for item in moved_items}),
    )


def _box_path_length(boxes_by_id: Mapping[str, DestinationBox], box_id: str) -> int:
    length = 0
    cursor: str | None = box_id
    visited: set[str] = set()
    while cursor and cursor not in visited and len(visited) < 128:
        visited.add(cursor)
        box = boxes_by_id.get(cursor)
        if box is None:
            break
        length += 1
        cursor = box.parent_box_id
    return length


def _score_pair(left: _ItemFeatures, right: _ItemFeatures) -> _PairScore:
    shared_tokens = left.tokens.intersection(right.tokens)
    score = 0.0
    evidence: set[str] = set()
    for token in shared_tokens:
        weight = 0
        if left.fields["tag"].intersection(right.fields["tag"]).issuperset({token}):
            weight = max(weight, 3)
        if token in left.fields["name"] or token in right.fields["name"]:
            weight = max(weight, 3)
        if token in left.fields["alias"] or token in right.fields["alias"]:
            weight = max(weight, 2)
        if token in left.fields["description"] or token in right.fields["description"]:
            weight = max(weight, 1)
        score += weight
        evidence.add(token)

    shared_tasks = left.task_ids.intersection(right.task_ids)
    score += 2 * len(shared_tasks)
    evidence.update(f"tarea:{task_id}" for task_id in shared_tasks)
    content_score = score
    if left.location_key and left.location_key == right.location_key:
        score += 0.5
        evidence.add("ubicación compartida")
    return _PairScore(score=score, content_score=content_score, evidence=tuple(sorted(evidence)))


def _build_groups(
    features_by_id: Mapping[str, _ItemFeatures], edges: Mapping[tuple[str, str], _PairScore]
) -> list[AffinitySuggestion]:
    neighbors: dict[str, set[str]] = {item_id: set() for item_id in features_by_id}
    for left_id, right_id in edges:
        neighbors[left_id].add(right_id)
        neighbors[right_id].add(left_id)

    components: list[set[str]] = []
    visited: set[str] = set()
    for start_id in sorted(neighbors):
        if start_id in visited or not neighbors[start_id]:
            continue
        component: set[str] = set()
        pending = [start_id]
        while pending:
            item_id = pending.pop()
            if item_id in visited:
                continue
            visited.add(item_id)
            component.add(item_id)
            pending.extend(sorted(neighbors[item_id] - visited, reverse=True))
        components.append(component)

    groups: list[AffinitySuggestion] = []
    for component in components:
        for member_ids in _split_component(component, neighbors, edges):
            member_edges: dict[tuple[str, str], _PairScore] = {}
            for item_id in member_ids:
                for neighbor_id in neighbors[item_id].intersection(member_ids):
                    pair_id = (item_id, neighbor_id)
                    if item_id < neighbor_id and pair_id in edges:
                        member_edges[pair_id] = edges[pair_id]
            if not member_edges:
                continue
            evidence_by_item: dict[str, set[str]] = {item_id: set() for item_id in member_ids}
            for (left_id, right_id), pair_score in member_edges.items():
                evidence_by_item[left_id].update(pair_score.evidence)
                evidence_by_item[right_id].update(pair_score.evidence)
            strongest_edge = max(pair_score.score for pair_score in member_edges.values())
            groups.append(
                AffinitySuggestion(
                    item_ids=tuple(sorted(member_ids)),
                    confidence="Alta" if strongest_edge >= 6 else "Media",
                    total_score=sum(pair_score.score for pair_score in member_edges.values()),
                    evidence_by_item={
                        item_id: tuple(sorted(evidence_by_item[item_id]))
                        for item_id in sorted(member_ids)
                    },
                    item_scores={
                        item_id: sum(
                            pair_score.score
                            for pair_id, pair_score in member_edges.items()
                            if item_id in pair_id
                        )
                        for item_id in sorted(member_ids)
                    },
                )
            )
    return groups


def _split_component(
    component: set[str],
    neighbors: Mapping[str, set[str]],
    edges: Mapping[tuple[str, str], _PairScore],
) -> list[set[str]]:
    remaining = set(component)
    chunks: list[set[str]] = []
    while remaining:
        if len(remaining) <= 30:
            chunks.append(remaining)
            break

        def weighted_degree(item_id: str) -> float:
            return sum(
                _edge_score(edges, item_id, neighbor_id)
                for neighbor_id in neighbors[item_id].intersection(remaining)
            )

        seed_id = min(remaining, key=lambda item_id: (-weighted_degree(item_id), item_id))
        rest = sorted(
            remaining - {seed_id},
            key=lambda item_id: (
                -_edge_score(edges, seed_id, item_id),
                -weighted_degree(item_id),
                item_id,
            ),
        )
        chunk = {seed_id, *rest[:29]}
        chunks.append(chunk)
        remaining.difference_update(chunk)
    return chunks


def _edge_score(
    edges: Mapping[tuple[str, str], _PairScore], left_id: str, right_id: str
) -> float:
    pair_id = (left_id, right_id) if left_id < right_id else (right_id, left_id)
    pair_score = edges.get(pair_id)
    return pair_score.score if pair_score is not None else 0.0
