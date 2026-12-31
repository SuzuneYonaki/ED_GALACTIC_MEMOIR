"""Overlay adjustment window: open/close, opacity, position presets, wiring (no real window)."""
import os
from pathlib import Path

import pytest

from app.services import overlay_adjust as oa
from app.services import window_placement as wp


class _View:
    def __init__(self, panel):
        self.panel, self.calls, self.state, self.labels = panel, [], None, None

    def show(self):
        self.calls.append("show")

    def close(self):
        self.calls.append("close")

    def raise_window(self):
        self.calls.append("raise")

    def set_labels(self, labels):
        self.labels = dict(labels)

    def set_state(self, state):
        self.state = state
        # A real control raises its change event while being filled
        self.panel.on_opacity(state["opacity"])
        self.panel.on_pin(state["placement"]["enabled"])


def _make(tmp_path):
    """The panel on top of the real saved-settings functions."""
    path = tmp_path / "window_prefs.json"
    app = {"opacity": 80, "placement": wp.normalize({}), "overlay": True}
    log = {"views": [], "writes": 0, "exits": 0}

    def set_opacity(value):
        log["writes"] += 1
        app["opacity"] = value
        wp.save_opacity(path, "live", value)

    def set_placement(patch):
        log["writes"] += 1
        app["placement"] = wp.apply_patch(app["placement"], patch)
        wp.save_placement(path, "live", app["placement"])

    def factory(panel):
        log["views"].append(_View(panel))
        return log["views"][-1]

    panel = oa.OverlayAdjust(
        run_ui=lambda fn: fn(), view_factory=factory, get_state=lambda: dict(app),
        set_opacity=set_opacity, set_placement=set_placement,
        exit_overlay=lambda: log.__setitem__("exits", log["exits"] + 1),
    )
    return panel, app, log, path


def test_open_and_close_keep_no_state(tmp_path):
    panel, _, log, _ = _make(tmp_path)
    assert panel.tray_label() == "調整窓を開く"
    panel.toggle()
    assert panel.is_open and panel.tray_label() == "調整窓を閉じる"
    panel.toggle()
    assert not panel.is_open and log["views"][0].calls == ["show", "close"]
    panel.toggle()
    panel.on_closed()  # closed with its own close box
    assert not panel.is_open
    panel.toggle()
    assert len(log["views"]) == 3 and panel.is_open


def test_it_never_opens_twice(tmp_path):
    panel, _, log, _ = _make(tmp_path)
    panel._open()
    panel._open()
    assert len(log["views"]) == 1


def test_filling_the_window_saves_nothing(tmp_path):
    panel, _, log, path = _make(tmp_path)
    panel.toggle()
    panel.refresh()
    assert log["writes"] == 0 and not path.exists()
    assert log["views"][0].state["opacity"] == 80


def test_opacity_is_applied_and_saved(tmp_path):
    panel, app, _, path = _make(tmp_path)
    panel.on_opacity(45)
    assert app["opacity"] == 45 and wp.load_opacity(path, "live") == 45
    panel.on_opacity(5)
    assert wp.load_opacity(path, "live") == 30


def test_presets_and_pin_switch(tmp_path):
    panel, app, _, path = _make(tmp_path)
    for anchor in wp.ANCHORS:
        panel.on_anchor(anchor)
        saved = wp.load_placement(path, "live")
        assert saved["anchor"] == anchor and saved["enabled"]
    panel.on_pin(False)
    assert not app["placement"]["enabled"] and not wp.load_placement(path, "live")["enabled"]


def test_exit_button_and_labels(tmp_path):
    panel, _, log, _ = _make(tmp_path)
    panel.toggle()
    panel.on_exit_overlay()
    assert log["exits"] == 1
    panel.set_labels({"title": "Overlay Settings", "tray_close": "Close", "bogus": "x", "pin": 3})
    assert log["views"][0].labels["title"] == "Overlay Settings"
    assert panel.tray_label() == "Close" and "bogus" not in panel.labels
    assert panel.labels["pin"] == oa.DEFAULT_LABELS["pin"]


def test_real_form_keeps_the_no_activate_style():
    """Builds the actual form without showing it."""
    if os.name != "nt":
        pytest.skip("WinForms window is Windows only")
    pytest.importorskip("clr")
    import ctypes
    from ctypes import wintypes

    panel = oa.OverlayAdjust(
        run_ui=lambda fn: fn(), view_factory=None, get_state=dict,
        set_opacity=lambda v: None, set_placement=lambda p: None, exit_overlay=lambda: None)
    view = oa.WinFormsAdjustView(panel)
    try:
        view.set_labels(panel.labels)  # setting the title rebuilds the window styles
        hwnd = wintypes.HWND(int(view.form.Handle.ToInt64()))
        assert ctypes.windll.user32.GetWindowLongW(hwnd, -20) & 0x08000000
        assert not view.form.Visible
    finally:
        view.close()


def test_adjust_window_is_wired():
    run_py = Path("run.py").read_text(encoding="utf-8")
    assert "on_toggle_adjust=_adjust.toggle" in run_py
    assert "window_api.set_overlay_opacity(value)" in run_py
    assert "window_api.set_window_placement(patch)" in run_py
    i18n = Path("app/ui/js/i18n.js").read_text(encoding="utf-8")
    for key in ("title", "opacity", "pin", "exit", "tray_open", "tray_close"):
        assert i18n.count(f"overlay_adjust_{key}:") == 2
    js = Path("app/ui/js/app.js").read_text(encoding="utf-8")
    assert "function pushOverlayAdjustLabels()" in js
