from contextlib import nullcontext
from types import SimpleNamespace

from app.commands import medication_expiry_notifications as command


def test_command_runs_service_and_prints_safe_summary(monkeypatch, capsys):
    fake_db = object()
    expected = SimpleNamespace(
        processed_warehouses=2,
        attempted=3,
        delivered=2,
        failed=1,
        skipped=4,
        empty_warehouses=1,
    )
    calls = []
    monkeypatch.setattr(command, "SessionLocal", lambda: nullcontext(fake_db))
    monkeypatch.setattr(
        command,
        "process_due_warehouses",
        lambda db: calls.append(db) or expected,
    )

    assert command.main() == 0
    assert calls == [fake_db]
    assert capsys.readouterr().out.strip() == (
        "Medication expiry notifications: warehouses=2 attempted=3 delivered=2 "
        "failed=1 skipped=4 empty=1"
    )
