from pathlib import Path
from fastapi.testclient import TestClient


def test_get_app_mode_defaults_to_explorer(monkeypatch):
    monkeypatch.delenv("ED_MEMOIR_MODE", raising=False)
    from app import config
    assert config.get_app_mode() == "explorer"

    from app.server.api import app
    client = TestClient(app, base_url="http://127.0.0.1:8000")
    res = client.get("/api/app_mode")
    assert res.status_code == 200
    data = res.json()
    assert data["mode"] == "explorer"
    assert data["port"] == 8686


def test_get_app_mode_live_via_env(monkeypatch):
    monkeypatch.setenv("ED_MEMOIR_MODE", "live")
    from app import config
    assert config.get_app_mode() == "live"

    from app.server.api import app
    client = TestClient(app, base_url="http://127.0.0.1:8000")
    res = client.get("/api/app_mode")
    assert res.status_code == 200
    data = res.json()
    assert data["mode"] == "live"
    assert data["port"] == 8687


def test_live_entry_and_spec_exist():
    run_live = Path("run_live.py")
    assert run_live.exists()
    assert 'os.environ["ED_MEMOIR_MODE"] = "live"' in run_live.read_text(encoding="utf-8")

    spec_live = Path("ED_GALACTIC_MEMOIR_LIVE.spec")
    assert spec_live.exists()
    spec_text = spec_live.read_text(encoding="utf-8")
    assert "run_live.py" in spec_text
    assert "name='ED_GALACTIC_MEMOIR_LIVE'" in spec_text
