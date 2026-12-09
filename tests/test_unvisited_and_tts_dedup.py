"""
test_unvisited_and_tts_dedup.py - Regression tests for Step 1:
1. Unvisited / external-cache systems are excluded from /api/systems and flush_dirty_systems.
2. Backend TTS alerts do not fire when engine is web_speech/webspeech, and deduplicate per body.
"""
import json
import sqlite3
from pathlib import Path
import pytest
from fastapi.testclient import TestClient

from app.db.database import init_db
from app.parser.journal_parser import JournalParser
from app.server.api import app


@pytest.fixture
def isolated_db(tmp_path, monkeypatch):
    db_path = tmp_path / "test_unvisited.db"
    monkeypatch.setattr("app.config.DB_PATH", db_path)
    monkeypatch.setattr("app.db.database.DB_PATH", db_path)
    conn = sqlite3.connect(db_path)
    init_db(conn, force=True)
    conn.close()
    return db_path


def test_api_systems_excludes_unvisited_and_external(isolated_db, monkeypatch):
    conn = sqlite3.connect(isolated_db)
    conn.row_factory = sqlite3.Row
    c = conn.cursor()
    # Visited local system
    c.execute("""
        INSERT INTO systems (system_address, star_system, star_pos_x, star_pos_y, star_pos_z,
                             first_visited, last_visited, visit_count, is_external)
        VALUES (1001, 'Visited Alpha', 10.0, 20.0, 30.0, '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z', 2, 0)
    """)
    # Unvisited external system (EDSM / Spansh cache)
    c.execute("""
        INSERT INTO systems (system_address, star_system, star_pos_x, star_pos_y, star_pos_z,
                             first_visited, last_visited, visit_count, is_external)
        VALUES (1002, 'Unvisited EDSM Beta', 11.0, 21.0, 31.0, NULL, NULL, 0, 1)
    """)
    # Unvisited local system (visit_count = 0)
    c.execute("""
        INSERT INTO systems (system_address, star_system, star_pos_x, star_pos_y, star_pos_z,
                             first_visited, last_visited, visit_count, is_external)
        VALUES (1003, 'Unvisited Local Gamma', 12.0, 22.0, 32.0, NULL, NULL, 0, 0)
    """)
    conn.commit()
    conn.close()

    monkeypatch.setattr("app.server.api.get_db_connection", lambda: _open_row_conn(isolated_db))

    client = TestClient(app)
    res = client.get("/api/systems?limit=50")
    assert res.status_code == 200
    data = res.json()
    names = [s["star_system"] for s in data["systems"]]
    assert names == ["Visited Alpha"]


def _open_row_conn(db_path: Path):
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    return conn


def test_flush_dirty_systems_inserts_zero_visit_count_for_unvisited(isolated_db):
    conn = _open_row_conn(isolated_db)
    c = conn.cursor()
    # Insert a body for a system that never had FSDJump / Location
    c.execute("""
        INSERT INTO bodies (system_address, star_system, body_id, body_name, planet_class, scan_timestamp)
        VALUES (9999, 'Ghost Unvisited System', 1, 'Ghost Body 1', 'High metal content body', '2026-12-01T00:00:00Z')
    """)
    conn.commit()

    parser = JournalParser(db_conn=conn, is_live=False)
    parser.dirty_systems.add(9999)
    parser.flush_dirty_systems(commit=True)

    c.execute("SELECT visit_count, is_external FROM systems WHERE system_address = 9999")
    row = c.fetchone()
    conn.close()

    assert row is not None
    assert row["visit_count"] == 0
    assert row["is_external"] == 0


def test_backend_high_bio_tts_skips_web_speech_and_dedups_voicevox(isolated_db, tmp_path, monkeypatch):
    conn = _open_row_conn(isolated_db)
    settings_path = tmp_path / "tts_settings.json"
    monkeypatch.setattr("app.config.DATA_DIR", tmp_path)

    spoken = []
    monkeypatch.setattr("app.parser.journal_parser.tts_service.enqueue_speak", lambda text, priority=False: spoken.append(text) or True)

    parser = JournalParser(db_conn=conn, is_live=True)
    parser.current_star_system = "Test Bio System"

    preds = [{"species": "Stratum Tectonicas", "base_value": 19010800, "first_discovery_value": 95054000}]

    # 1. When engine is web_speech, backend must NOT speak
    settings_path.write_text(json.dumps({
        "enabled": True,
        "highBioEnabled": True,
        "highBioMode": "both",
        "engine": "web_speech",
        "highBioThreshold": 40000000,
    }), encoding="utf-8")
    assert parser._check_and_trigger_high_bio_alert(5001, 1, "Test Bio System A 1", preds, bio_signals=1) is False
    assert spoken == []

    # 2. When engine is voicevox, backend speaks once and deduplicates across Scan / FSSBodySignals
    settings_path.write_text(json.dumps({
        "enabled": True,
        "highBioEnabled": True,
        "highBioMode": "both",
        "engine": "voicevox",
        "highBioThreshold": 40000000,
    }), encoding="utf-8")
    assert parser._check_and_trigger_high_bio_alert(5001, 1, "Test Bio System A 1", preds, bio_signals=1) is True
    assert parser._check_and_trigger_high_bio_alert(5001, 0, "Test Bio System A 1", preds, bio_signals=1) is False
    assert len(spoken) == 1
    conn.close()


def test_frontend_tts_guards_in_app_js():
    app_js = Path("app/ui/js/app.js").read_text(encoding="utf-8")
    assert "if (isLiveGggTrigger && ttsState.highBioEnabled)" in app_js
    assert "ttsState.engine !== 'voicevox'" in app_js
