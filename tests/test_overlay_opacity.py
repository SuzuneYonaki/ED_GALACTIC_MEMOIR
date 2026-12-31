"""Overlay opacity: range, saved setting, application and wiring (no real window needed)."""
import json
import types
from pathlib import Path

import pytest

from app.services import win_tray_overlay as wto
from app.services import window_placement as wp


@pytest.mark.parametrize("given,expected", [
    (0, 30), (29, 30), (30, 30), (55.6, 56), ("70", 70), (100, 100), (250, 100),
    (None, 80), ("abc", 80), (float("nan"), 80), (float("inf"), 80),
])
def test_ui_values_are_clamped(given, expected):
    assert wp.clamp_opacity(given) == expected


def test_save_and_load_keep_other_keys(tmp_path):
    path = tmp_path / "window_prefs.json"
    path.write_text(json.dumps({"close_behavior": "tray", "placement": {"live": {"enabled": True}},
                                "overlay_opacity": {"other": 40}}), encoding="utf-8")
    wp.save_opacity(path, "live", 55)
    data = json.loads(path.read_text(encoding="utf-8"))
    assert data["overlay_opacity"] == {"other": 40, "live": 55}
    assert data["close_behavior"] == "tray" and data["placement"]["live"]["enabled"]
    assert wp.load_opacity(path, "live") == 55


@pytest.mark.parametrize("content", [
    None, "not json", "[]", '{"close_behavior": "tray"}', '{"overlay_opacity": 55}',
    '{"overlay_opacity": {"live": 5}}', '{"overlay_opacity": {"live": 101}}',
    '{"overlay_opacity": {"live": "55"}}', '{"overlay_opacity": {"live": true}}',
])
def test_old_or_damaged_files_give_the_default(tmp_path, content):
    path = tmp_path / "window_prefs.json"
    if content is not None:
        path.write_text(content, encoding="utf-8")
    assert wp.load_opacity(path, "live") == 80


def test_full_opacity_keeps_the_layered_style():
    assert wto.overlay_form_opacity(1.0) < 1.0
    assert int(wto.overlay_form_opacity(1.0) * 255) == 254
    assert wto.overlay_form_opacity(0.1) == 0.30


def test_change_applies_at_once_only_while_the_overlay_is_on(monkeypatch):
    monkeypatch.setattr(wto, "_run_on_ui_thread", lambda win, fn: fn())
    monkeypatch.setattr(wto.os, "name", "nt")
    form = types.SimpleNamespace(Opacity=1.0)
    ctrl = wto.WindowStyleController()
    ctrl.attach_window(types.SimpleNamespace(native=form))
    ctrl.set_overlay_opacity(50)
    assert form.Opacity == 1.0  # normal window untouched
    ctrl.is_overlay = True
    ctrl.set_overlay_opacity(40)
    assert form.Opacity == 0.40


def test_opacity_is_wired():
    run_py = Path("run.py").read_text(encoding="utf-8")
    assert 'WINDOW_CONTROL_HOOKS["set_overlay_opacity"]' in run_py
    assert "load_opacity(_win_prefs_file, APP_MODE)" in run_py
    api_py = Path("app/server/api.py").read_text(encoding="utf-8")
    assert '"/api/window/overlay_opacity"' in api_py
    modals = Path("app/ui/components/modals.html").read_text(encoding="utf-8")
    assert modals.index("cb-setting-live-overlay") < modals.index("setting-live-overlay-opacity")
    assert modals.index("setting-live-overlay-opacity") < modals.index("cb-setting-live-pin")
    i18n = Path("app/ui/js/i18n.js").read_text(encoding="utf-8")
    assert i18n.count("settings_live_overlay_opacity_title:") == 2
    assert i18n.count("settings_live_overlay_opacity_desc:") == 2
    js = Path("app/ui/js/app.js").read_text(encoding="utf-8")
    assert "initOverlayOpacityUI();" in js
