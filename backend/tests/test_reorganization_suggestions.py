from dataclasses import dataclass

from app.services.reorganization_suggestions import (
    AffinitySuggestion,
    build_affinity_suggestions,
    find_common_tokens,
    load_task_vocabulary,
    select_suggestion_destinations,
    singularize_spanish_token,
    tokenize_text,
)


def test_suggestion_tokenization_normalizes_accents_and_spanish_plurals():
    assert tokenize_text("Brochas y cintas de enmascarar") == {
        "brocha",
        "y",
        "cinta",
        "de",
        "enmascarar",
    }
    assert tokenize_text("Pinceles, lápices y cables") == {
        "pincel",
        "lapiz",
        "y",
        "cable",
    }
    assert singularize_spanish_token("año") == "año"
    assert singularize_spanish_token("ano") == "ano"


def test_common_terms_are_removed_only_above_ten_percent():
    documents = [
        {"pintura", "caja"},
        {"brocha", "caja"},
        {"rodillo", "caja"},
        {"cinta", "caja"},
        {"lija", "caja"},
        {"pincel", "caja"},
        {"mascara", "caja"},
        {"guantes", "caja"},
        {"papel", "caja"},
        {"bandeja", "caja"},
    ]

    assert find_common_tokens(documents) == {"caja"}
    assert find_common_tokens(documents, max_share=0.2) == {"caja"}
    assert "pintura" not in find_common_tokens(documents)


def test_task_vocabulary_is_versioned_and_matches_normalized_item_terms():
    vocabulary = load_task_vocabulary()

    assert vocabulary.version == "1"
    assert "pintura" in vocabulary.tasks["pintura"]
    assert "brocha" in vocabulary.tasks["pintura"]


@dataclass
class ItemStub:
    id: str
    name: str
    box_id: str
    description: str | None = None
    aliases: list[str] | None = None
    tags: list[str] | None = None


@dataclass
class BoxStub:
    id: str
    parent_box_id: str | None = None
    kind: str = "normal"
    is_inbound: bool = False
    deleted_at: object | None = None


def _suggestion(item_ids: list[str], scores: dict[str, float] | None = None) -> AffinitySuggestion:
    return AffinitySuggestion(
        item_ids=tuple(item_ids),
        confidence="Media",
        total_score=12,
        evidence_by_item={item_id: () for item_id in item_ids},
        item_scores=scores or {item_id: 1 for item_id in item_ids},
    )


def _paint_fixture() -> list[ItemStub]:
    related = [
        ItemStub(id="paint", name="Pintura", box_id="box-paint"),
        ItemStub(
            id="brush",
            name="Brocha",
            box_id="box-brush",
            description="Pintura para pared",
        ),
        ItemStub(
            id="tape",
            name="Cinta de enmascarar",
            box_id="box-tape",
            description="Pintar pared",
        ),
    ]
    unrelated = [
        ItemStub(id=f"other-{index:02}", name=f"Artículo exclusivo {index:02}", box_id=f"box-{index:02}")
        for index in range(17)
    ]
    return related + unrelated


def test_affinity_groups_paint_brocha_and_cinta_with_visible_evidence():
    suggestions = build_affinity_suggestions(_paint_fixture(), {})

    assert len(suggestions) == 1
    suggestion = suggestions[0]
    assert suggestion.item_ids == ("brush", "paint", "tape")
    assert suggestion.confidence == "Media"
    assert "pintura" in suggestion.evidence_by_item["paint"]
    assert "tarea:pintura" in suggestion.evidence_by_item["tape"]


def test_affinity_confidence_is_high_at_six_points():
    related = [
        ItemStub(id="a", name="Pintura brocha", box_id="box-a"),
        ItemStub(id="b", name="Pintura brocha", box_id="box-b"),
    ]
    unrelated = [
        ItemStub(id=f"other-{index:02}", name=f"Único artículo {index:02}", box_id=f"box-{index:02}")
        for index in range(18)
    ]

    suggestions = build_affinity_suggestions(related + unrelated, {})

    assert len(suggestions) == 1
    assert suggestions[0].confidence == "Alta"


def test_location_alone_never_creates_an_affinity_suggestion():
    items = [
        ItemStub(id="hammer", name="Martillo", box_id="box-a"),
        ItemStub(id="gloves", name="Guantes", box_id="box-b"),
    ]

    assert build_affinity_suggestions(items, {"box-a": "Estante 4", "box-b": "estante 4"}) == []


def test_insufficient_shared_metadata_returns_no_suggestions():
    items = [
        ItemStub(id="one", name="Taladro", box_id="box-a"),
        ItemStub(id="two", name="Guantes", box_id="box-b"),
        ItemStub(id="three", name="Linterna", box_id="box-c"),
        ItemStub(id="four", name="Escalera", box_id="box-d"),
    ]

    assert build_affinity_suggestions(items, {}) == []


def test_affinity_order_is_stable_and_limited_to_ten_groups():
    items = [
        ItemStub(id=f"item-{pair:02}-{side}", name="Artículo", box_id=f"box-{pair:02}-{side}", tags=[f"relacion{pair:02}"])
        for pair in range(12)
        for side in ("a", "b")
    ]

    first = build_affinity_suggestions(items, {})
    second = build_affinity_suggestions(list(reversed(items)), {})

    assert first == second
    assert len(first) == 10
    assert all(len(suggestion.item_ids) == 2 for suggestion in first)
    assert all(suggestion.confidence == "Media" for suggestion in first)


def test_affinity_group_is_capped_at_thirty_items():
    codes = [f"code{chr(97 + index // 26)}{chr(97 + index % 26)}" for index in range(35)]
    hub = ItemStub(id="item-hub", name="Herramienta", box_id="box-hub", tags=codes)
    leaves = [
        ItemStub(id=f"item-{code}", name="Herramienta", box_id=f"box-{code}", tags=[code])
        for code in codes
    ]

    suggestions = build_affinity_suggestions([hub, *leaves], {})

    assert suggestions
    assert max(len(suggestion.item_ids) for suggestion in suggestions) == 30


def test_destination_consolidates_into_box_with_most_group_items():
    items = {
        "one": ItemStub(id="one", name="Uno", box_id="box-a"),
        "two": ItemStub(id="two", name="Dos", box_id="box-a"),
        "three": ItemStub(id="three", name="Tres", box_id="box-a"),
        "four": ItemStub(id="four", name="Cuatro", box_id="box-b"),
        "five": ItemStub(id="five", name="Cinco", box_id="box-b"),
    }
    boxes = {box_id: BoxStub(box_id) for box_id in ("box-a", "box-b")}

    selected = select_suggestion_destinations(
        [_suggestion(list(items))], items, boxes
    )

    assert selected[0].destination_box_id == "box-a"
    assert selected[0].transfers == 2
    assert selected[0].boxes_to_open == 1


def test_destination_avoids_inbound_box_even_when_it_holds_the_majority():
    items = {
        f"inbound-{index}": ItemStub(
            id=f"inbound-{index}", name=f"Entrada {index}", box_id="inbound"
        )
        for index in range(4)
    }
    items["normal"] = ItemStub(id="normal", name="Normal", box_id="normal")
    boxes = {
        "inbound": BoxStub(id="inbound", is_inbound=True),
        "normal": BoxStub(id="normal"),
    }
    scores = {"inbound-0": 8, "inbound-1": 7, "inbound-2": 6, "inbound-3": 5, "normal": 1}

    selected = select_suggestion_destinations(
        [_suggestion(list(items), scores)], items, boxes
    )

    assert selected[0].destination_box_id == "normal"
    assert selected[0].transfers == 4
    assert selected[0].boxes_to_open == 1


def test_destination_drops_group_when_every_member_is_in_inbound_box():
    items = {
        item_id: ItemStub(id=item_id, name=item_id, box_id="inbound")
        for item_id in ("one", "two")
    }

    assert select_suggestion_destinations(
        [_suggestion(list(items))], items, {"inbound": BoxStub("inbound", is_inbound=True)}
    ) == []


def test_destination_excludes_medication_and_deleted_boxes():
    items = {
        "medicine-1": ItemStub(id="medicine-1", name="Medicine 1", box_id="medicine"),
        "medicine-2": ItemStub(id="medicine-2", name="Medicine 2", box_id="medicine"),
        "deleted": ItemStub(id="deleted", name="Deleted", box_id="deleted"),
        "normal": ItemStub(id="normal", name="Normal", box_id="normal"),
    }
    boxes = {
        "medicine": BoxStub("medicine", kind="medication"),
        "deleted": BoxStub("deleted", deleted_at="deleted"),
        "normal": BoxStub("normal"),
    }
    scores = {"medicine-1": 100, "medicine-2": 90, "deleted": 80, "normal": 1}

    selected = select_suggestion_destinations(
        [_suggestion(list(items), scores)], items, boxes
    )

    assert selected[0].destination_box_id == "normal"


def test_destination_uses_shorter_box_path_after_effort_ties():
    items = {
        f"a-{index}": ItemStub(id=f"a-{index}", name=f"A {index}", box_id="a")
        for index in range(2)
    }
    items.update(
        {
            f"b-{index}": ItemStub(id=f"b-{index}", name=f"B {index}", box_id="b")
            for index in range(2)
        }
    )
    boxes = {
        "root": BoxStub("root"),
        "a": BoxStub("a", parent_box_id="root"),
        "b": BoxStub("b"),
    }

    selected = select_suggestion_destinations(
        [_suggestion(list(items))], items, boxes
    )

    assert selected[0].destination_box_id == "b"
    assert selected[0].transfers == 2
