"""One-time repair of databases built by versions that skipped journal content."""
import json
import os

import pytest

from app.db import database
from app.parser.journal_parser import JournalParser
from app.services import journal_repair


@pytest.fixture
def parser(tmp_path, monkeypatch):
    monkeypatch.setattr(database, "DB_PATH", tmp_path / "t.db")
    database.init_db(force=True)
    conn = database.get_db_connection()
    yield JournalParser(conn)
    conn.close()


def _line(event, ts, system, addr, **extra):
    data = {"timestamp": f"2026-12-25T{ts}Z", "event": event, "StarSystem": system,
            "SystemAddress": addr, "StarPos": [1.0, 2.0, 3.0], **extra}
    return (json.dumps(data) + "\r\n").encode()


def _scalar(parser, sql):
    return parser.conn.execute(sql).fetchone()[0]


def _damaged_db(parser, tmp_path):
    """Parsed Alpha, then lost the jump to Beta while the offset advanced past it."""
    log = tmp_path / "Journal.2026-12-25T000000.01.log"
    organic = {"timestamp": "2026-12-25T00:05:00Z", "event": "ScanOrganic", "ScanType": "Log",
               "SystemAddress": 1, "Body": 2, "Genus": "g", "Species": "s", "Variant": "v"}
    content = _line("FSDJump", "00:00:00", "Alpha", 1) + (json.dumps(organic) + "\r\n").encode()
    log.write_bytes(content)
    parser.parse_file(str(log))
    log.write_bytes(content + _line("FSDJump", "00:30:00", "Beta", 2))
    stat = log.stat()
    parser.conn.execute("UPDATE parsed_files SET file_size = ?, last_modified = ?, last_line_offset = ?",
                        (stat.st_size, stat.st_mtime, stat.st_size))
    parser.conn.execute("UPDATE systems SET visit_count = 5")
    parser.conn.commit()


def test_repair_restores_skipped_jump_without_duplicates(parser, tmp_path):
    _damaged_db(parser, tmp_path)
    assert journal_repair.prepare(parser.conn) is True
    assert (tmp_path / journal_repair.BACKUP_NAME).exists()

    result = journal_repair.run(parser, tmp_path)

    assert result["files_reread"] == 1
    assert _scalar(parser, "SELECT visit_count FROM systems WHERE star_system = 'Alpha'") == 1
    assert _scalar(parser, "SELECT visit_count FROM systems WHERE star_system = 'Beta'") == 1
    assert _scalar(parser, "SELECT COUNT(*) FROM scanned_organics") == 1
    assert journal_repair.prepare(parser.conn) is False


def test_interrupted_repair_resumes(parser, tmp_path):
    _damaged_db(parser, tmp_path)
    journal_repair.prepare(parser.conn)
    parser.conn.execute("DELETE FROM parsed_files")
    parser.conn.commit()
    parser.parse_all_journals(str(tmp_path))  # re-read without the duplicate cleanup

    assert journal_repair.prepare(parser.conn) is True
    journal_repair.run(parser, tmp_path)
    assert _scalar(parser, "SELECT COUNT(*) FROM scanned_organics") == 1


def test_new_database_needs_no_repair(parser, tmp_path):
    assert journal_repair.prepare(parser.conn) is False
    assert not (tmp_path / journal_repair.BACKUP_NAME).exists()


def test_missing_journal_folder_retries_next_launch(parser, tmp_path):
    _damaged_db(parser, tmp_path)
    journal_repair.prepare(parser.conn)
    assert journal_repair.run(parser, tmp_path / "nowhere") == {"skipped": True}
    assert journal_repair.prepare(parser.conn) is True


def test_low_disk_space_stops_the_repair(parser, tmp_path, monkeypatch):
    _damaged_db(parser, tmp_path)
    monkeypatch.setattr(journal_repair.shutil, "disk_usage", lambda p: type("U", (), {"free": 0})())
    with pytest.raises(OSError):
        journal_repair.prepare(parser.conn)
    assert not (tmp_path / journal_repair.BACKUP_NAME).exists()


def test_live_repair_does_not_import_unread_journals(parser, tmp_path):
    _damaged_db(parser, tmp_path)
    (tmp_path / "Journal.2026-12-20T000000.01.log").write_bytes(_line("FSDJump", "00:00:00", "Gamma", 3))
    journal_repair.prepare(parser.conn)

    result = journal_repair.run(parser, tmp_path, only_parsed=True)

    assert result["files_reread"] == 1
    assert _scalar(parser, "SELECT COUNT(*) FROM systems WHERE star_system = 'Beta'") == 1
    assert _scalar(parser, "SELECT COUNT(*) FROM systems WHERE star_system = 'Gamma'") == 0
