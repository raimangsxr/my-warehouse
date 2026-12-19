from app.schemas.reorganization import ReorganizationBoxSummary, ReorganizationGroupResponse
from app.services.reorganization import order_reorganization_groups


def box(box_id: str, *path: str) -> ReorganizationBoxSummary:
    return ReorganizationBoxSummary(
        id=box_id,
        name=path[-1],
        short_code=box_id.upper(),
        kind="normal",
        is_inbound=False,
        path=list(path),
        path_ids=[f"{index}:{name}" for index, name in enumerate(path)],
    )


def group(source_id: str, destination_id: str, source_path: tuple[str, ...], destination_path: tuple[str, ...]):
    return ReorganizationGroupResponse(
        id=f"{source_id}:{destination_id}",
        sequence=0,
        source_box=box(source_id, *source_path),
        destination_box=box(destination_id, *destination_path),
        steps=[],
    )


def test_group_order_chains_the_previous_destination_before_opening_another_source():
    ordered = order_reorganization_groups(
        [
            group("box-b", "box-c", ("B",), ("C",)),
            group("box-c", "box-d", ("C",), ("D",)),
            group("box-a", "box-b", ("A",), ("B",)),
        ]
    )

    assert [entry.id for entry in ordered] == ["box-a:box-b", "box-b:box-c", "box-c:box-d"]
    assert [entry.sequence for entry in ordered] == [1, 2, 3]


def test_group_order_uses_path_then_id_as_a_stable_tie_breaker():
    ordered = order_reorganization_groups(
        [
            group("source", "destination-z", ("Origen",), ("Destino",)),
            group("source", "destination-a", ("Origen",), ("Destino",)),
        ]
    )

    assert [entry.destination_box.id for entry in ordered] == ["destination-a", "destination-z"]


def test_manual_destination_cycle_marks_all_groups_in_the_cycle_for_staging():
    ordered = order_reorganization_groups(
        [
            group("box-b", "box-a", ("B",), ("A",)),
            group("box-a", "box-b", ("A",), ("B",)),
        ]
    )

    assert [entry.id for entry in ordered] == ["box-a:box-b", "box-b:box-a"]
    assert all(entry.requires_staging for entry in ordered)
