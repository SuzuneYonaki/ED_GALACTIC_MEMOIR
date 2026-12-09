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


def test_switch_mode_api_validation_and_spawn(monkeypatch):
    from fastapi.testclient import TestClient
    from app.server import api as api_module

    spawned = []
    monkeypatch.setattr(
        api_module,
        "_spawn_detached_and_exit",
        lambda args, env_overrides=None, log_tag="Restart": spawned.append((args, env_overrides, log_tag)),
    )

    client = TestClient(api_module.app, base_url="http://127.0.0.1:8000")

    r_bad = client.post("/api/switch_mode", json={"target_mode": "invalid"})
    assert r_bad.status_code == 400

    r_live = client.post("/api/switch_mode", json={"target_mode": "live"})
    assert r_live.status_code == 200
    assert r_live.json()["target_mode"] == "live"
    assert len(spawned) == 1
    assert any("run_live.py" in str(a) for a in spawned[0][0])
    assert spawned[0][1] == {"ED_MEMOIR_MODE": "live"}

    r_exp = client.post("/api/switch_mode", json={"target_mode": "explorer"})
    assert r_exp.status_code == 200
    assert r_exp.json()["target_mode"] == "explorer"
    assert len(spawned) == 2
    assert any("run.py" in str(a) for a in spawned[1][0])
    assert spawned[1][1] == {"ED_MEMOIR_MODE": "explorer"}


def test_switch_mode_ui_and_i18n_wiring():
    header = Path("app/ui/components/header.html").read_text(encoding="utf-8")
    assert 'id="btn-switch-app-mode"' in header

    app_js = Path("app/ui/js/app.js").read_text(encoding="utf-8")
    assert "/api/app_mode" in app_js
    assert "/api/switch_mode" in app_js

    i18n_js = Path("app/ui/js/i18n.js").read_text(encoding="utf-8")
    for key in (
        "btn_switch_to_live",
        "btn_switch_to_explorer",
        "tip_switch_to_live",
        "tip_switch_to_explorer",
        "switching_mode_status",
        "switch_mode_failed",
    ):
        assert i18n_js.count(f"{key}:") == 2


def test_live_mode_slim_ui_css_and_recent_10_limit():
    css = Path("app/ui/css/style.css").read_text(encoding="utf-8")
    assert "body.mode-live #btn-open-region-map" in css
    assert "body.mode-live #btn-open-extremes" in css
    assert "body.mode-live #btn-rescan" in css
    assert "body.mode-live #left-controls-col .collapsible-group" in css
    assert "body.mode-live .pagination-bar" in css
    # Kept views must NOT be hidden in mode-live
    assert "body.mode-live #btn-view-bio," not in css
    assert "body.mode-live #btn-view-biolog" in css
    assert "body.mode-live #btn-view-flat" not in css
    assert "body.mode-live #btn-view-visits" not in css

    app_js = Path("app/ui/js/app.js").read_text(encoding="utf-8")
    assert "limit: '10'" in app_js
    assert "state.appMode === 'live'" in app_js


def test_window_starts_maximized():
    run_py = Path("run.py").read_text(encoding="utf-8")
    assert "maximized=False if is_live_mode else True" in run_py
