"""Journals rewritten in place, NUL gaps, and jump-only visit counting."""
import json
import os

import pytest

from app.db import database
from app.parser.journal_parser import JournalParser


@pytest.fixture
def parser(tmp_path, monkeypatch):
    monkeypatch.setattr(database, "DB_PATH", tmp_path / "t.db")
    database.init_db(force=True)
    conn = database.get_db_connection()
    yield JournalParser(conn)
    conn.close()


def _line(event, ts, system=None, addr=None, **extra):
    data = {"timestamp": f"2026-12-25T{ts}Z", "event": event, **extra}
    if system:
        data.update(StarSystem=system, SystemAddress=addr, StarPos=[1.0, 2.0, 3.0])
    return (json.dumps(data) + "\r\n").encode()


def _write(path, content, mtime):
    path.write_bytes(content)
    os.utime(path, (mtime, mtime))


def _visits(parser, system):
    row = parser.conn.execute("SELECT visit_count FROM systems WHERE star_system = ?", (system,)).fetchone()
    return row["visit_count"] if row else None


def test_login_location_is_not_a_visit(parser, tmp_path):
    log = tmp_path / "Journal.2026-12-25T000000.01.log"
    _write(log, _line("FSDJump", "00:00:00", "Alpha", 1)
           + _line("Location", "00:10:00", "Alpha", 1)
           + _line("Location", "00:20:00", "Alpha", 1), 1000)
    parser.parse_file(str(log))
    assert _visits(parser, "Alpha") == 1


def test_reparsing_a_jump_does_not_count_it_twice(parser, tmp_path):
    log = tmp_path / "Journal.2026-12-25T000000.01.log"
    _write(log, _line("FSDJump", "00:00:00", "Alpha", 1), 1000)
    parser.parse_file(str(log))
    parser.conn.execute("DELETE FROM parsed_files")
    parser.parse_file(str(log))
    assert _visits(parser, "Alpha") == 1
    assert parser.conn.execute("SELECT COUNT(*) FROM visits").fetchone()[0] == 1


def test_rewritten_journal_is_read_from_the_start(parser, tmp_path):
    log = tmp_path / "Journal.2026-12-25T000000.01.log"
    old = _line("Fileheader", "00:00:00") + _line("Music", "00:00:01", MusicTrack="x" * 2000)
    _write(log, old, 1000)
    parser.parse_file(str(log))

    new = (_line("Fileheader", "01:00:00") + _line("FSDJump", "01:01:00", "Beta", 2)
           + _line("Music", "01:02:00", MusicTrack="y" * 3000))
    _write(log, new, 2000)
    parser.parse_file(str(log))
    assert _visits(parser, "Beta") == 1


def test_nul_gap_filled_later_is_picked_up_without_replaying_the_tail(parser, tmp_path):
    log = tmp_path / "Journal.2026-12-25T000000.01.log"
    head = _line("Fileheader", "00:00:00")
    stale = _line("ScanOrganic", "00:30:00", ScanType="Log", SystemAddress=1, Body=1,
                  Species_Localised="Bacterium Aurasus")
    jump = _line("FSDJump", "01:00:00", "Gamma", 3)
    gap = len(jump) + 200
    _write(log, head + b"\x00" * gap + stale, 1000)
    parser.parse_file(str(log))

    _write(log, head + jump + b"\x00" * (gap - len(jump)) + stale, 2000)
    parser.parse_file(str(log))
    assert _visits(parser, "Gamma") == 1
    assert parser.conn.execute("SELECT COUNT(*) FROM scanned_organics").fetchone()[0] == 1
