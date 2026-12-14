"""
test_win_tray_overlay_and_prefs.py - Verification for Step 3 & Step 4:
1. win_tray_overlay module imports cleanly and exposes WindowStyleController & WinTrayIcon.
2. run.py exposes set_always_on_top, set_overlay_mode, set_close_behavior, get_window_prefs without window attribute on _WindowApi.
3. header.html has #btn-pin-top and #btn-live-overlay; modals.html has #setting-live-close-behavior.
"""
from pathlib import Path
from app.services.win_tray_overlay import WindowStyleController, WinTrayIcon


def test_win_tray_overlay_controller_defaults():
    ctrl = WindowStyleController()
    assert ctrl.is_pinned is False
    assert ctrl.is_overlay is False
    assert callable(getattr(WinTrayIcon, "ensure_started", None))
    assert callable(getattr(WinTrayIcon, "stop", None))


def test_run_py_has_tray_overlay_and_close_behavior_api():
    run_py = Path("run.py").read_text(encoding="utf-8")
    assert "def set_always_on_top(self, enabled: bool):" in run_py
    assert "def set_overlay_mode(self, enabled: bool, alpha: int = 212):" in run_py
    assert "def set_close_behavior(self, behavior: str):" in run_py
    assert "def get_window_prefs(self):" in run_py
    assert "window.events.closing += on_window_closing" in run_py
    assert 'APP_MODE == "live"' in run_py


def test_ui_has_pin_overlay_and_close_behavior_controls():
    header = Path("app/ui/components/header.html").read_text(encoding="utf-8")
    assert 'id="btn-pin-top"' in header
    assert 'id="btn-live-overlay"' in header

    modals = Path("app/ui/components/modals.html").read_text(encoding="utf-8")
    assert 'id="setting-live-close-behavior"' in modals

    css = Path("app/ui/css/style.css").read_text(encoding="utf-8")
    assert "body.live-overlay-active" in css
    assert "body.mode-live .btn-live-overlay-only" in css

    api_py = Path("app/server/api.py").read_text(encoding="utf-8")
    assert "/api/window/overlay" in api_py
    assert "/api/window/pin" in api_py
    assert "/api/window/close_behavior" in api_py
    assert "WINDOW_CONTROL_HOOKS" in api_py


def test_on_window_closing_return_semantics():
    run_py = Path("run.py").read_text(encoding="utf-8")
    assert "return False  # False cancels closing in pywebview Event.set()" in run_py
    assert "        return True\n" in run_py or "return True" in run_py
    assert "def resize_window(self, width: int, height: int):" in run_py
    assert 'WINDOW_CONTROL_HOOKS["resize_window"]' in run_py

    api_py = Path("app/server/api.py").read_text(encoding="utf-8")
    assert "/api/window/resize" in api_py


def test_webview_capture_flags_patch_edge_creation_properties():
    run_py = Path("run.py").read_text(encoding="utf-8")
    assert "--disable-features=ElasticOverscroll,CalculateNativeWinOcclusion" in run_py
    assert "--disable-gpu-compositing" in run_py
    assert "props.AdditionalBrowserArguments = merged" in run_py


def test_overlay_enforces_hwnd_topmost():
    mod = Path("app/services/win_tray_overlay.py").read_text(encoding="utf-8")
    assert "HWND_TOPMOST = -1" in mod
    assert "user32.SetWindowPos.argtypes" in mod
    assert "_reassert_topmost" in mod

    modals = Path("app/ui/components/modals.html").read_text(encoding="utf-8")
    assert 'id="cb-setting-live-overlay"' in modals
    js = Path("app/ui/js/app.js").read_text(encoding="utf-8")
    assert "cb-setting-live-overlay" in js
    assert "live-overlay-btn-enabled" in js
    css = Path("app/ui/css/style.css").read_text(encoding="utf-8")
    assert "body.mode-live:not(.live-overlay-btn-enabled) #btn-live-overlay" in css


def test_app_mode_endpoint_reports_can_switch():
    api_py = Path("app/server/api.py").read_text(encoding="utf-8")
    assert '"can_switch": bool(can_switch)' in api_py
    js = Path("app/ui/js/app.js").read_text(encoding="utf-8")
    assert "canSwitchAppMode" in js


def test_overlay_hides_view_bar_and_header_wraps():
    css = Path("app/ui/css/style.css").read_text(encoding="utf-8")
    assert "body.live-overlay-active .map-view-controls" in css
    assert "body.live-overlay-active #center-view-splitter" in css
    assert "flex-wrap: wrap;" in css







