"""Overlay height stretch: limit, direction, anchors and restore (no real window needed)."""
import sys
import types
from pathlib import Path

import pytest

from app.services import win_tray_overlay as wto
from app.services import window_placement as wp
from test_window_bounds import _FakeForm, _win, fake_win32  # noqa: F401  (fixture)

AREA = wp.Rect(0, 0, 1920, 1040)


def _form(height=300, min_height=90, left=100, top=50):
    form = _FakeForm()
    form.Left, form.Top, form.Width, form.Height = left, top, 750, height
    form.ClientSize = types.SimpleNamespace(Width=750, Height=height)  # borderless
    form.MinimumSize = types.SimpleNamespace(Width=750, Height=min_height)
    return form


def _fit(form, css_height, max_height=900, **kw):
    wto.set_window_bounds(_win(form), client_height=css_height, dpr=1.5,
                          max_height=max_height, **kw)


def test_limit_is_the_frame_before_the_overlay_unless_it_had_auto_shrunk():
    assert wp.overlay_max_height(800, False, 960) == 800
    assert wp.overlay_max_height(250, True, 960) == 960
    assert wp.overlay_max_height(1000, True, 960) == 1000


def test_height_is_clamped_and_small_shrinks_are_ignored():
    assert wp.overlay_fit_height(2000, 90, 900, 300, 18) == 900
    assert wp.overlay_fit_height(10, 90, 900, 300, 18) == 90
    assert wp.overlay_fit_height(285, 90, 900, 300, 18) == 300  # within the dead band
    assert wp.overlay_fit_height(281, 90, 900, 300, 18) == 281
    assert wp.overlay_fit_height(301, 90, 900, 300, 18) == 301  # growth is never ignored
    assert wp.overlay_fit_height(2000, 90, 900, 910, 18) == 900  # over the limit


def test_without_pinning_the_top_left_stays(fake_win32):
    _fit(_form(), 400)
    call = fake_win32[-1]
    assert call["flags"] & wto.SWP_NOMOVE and call["flags"] & wto.SWP_NOACTIVATE
    assert (call["cx"], call["cy"]) == (750, 600)  # width kept
    _fit(_form(), 2000)
    assert fake_win32[-1]["cy"] == 900


def test_no_call_when_nothing_would_change(fake_win32):
    _fit(_form(height=900), 2000)  # already at the limit
    _fit(_form(height=300), 195)  # shrink within the dead band
    assert fake_win32 == []


@pytest.mark.parametrize("anchor,y", [
    ("top-left", 0), ("middle-left", 220), ("center", 220), ("bottom-right", 440),
])
def test_pinned_overlay_keeps_its_anchor(fake_win32, monkeypatch, anchor, y):
    monkeypatch.setattr(wto, "_screens",
                        lambda: [wp.Monitor("D1", wp.Rect(0, 0, 1920, 1080), AREA, True)])
    placement = wp.normalize({"enabled": True, "anchor": anchor})
    _fit(_form(), 400, placement=placement)
    assert (fake_win32[-1]["y"], fake_win32[-1]["cy"]) == (y, 600)


def test_fitted_window_remembers_its_expanded_height():
    ctrl = wto.WindowStyleController()
    ctrl.note_fit(960, 1.5)  # expanded -> header only
    ctrl.note_fit(250, 1.5)  # a later fit does not overwrite it
    assert ctrl._fitted and ctrl._expanded_height == 960
    ctrl.note_expanded()
    assert not ctrl._fitted


def _forms_stub():
    states = types.SimpleNamespace(Normal="Normal", Maximized="Maximized", Minimized="Minimized")
    return types.SimpleNamespace(FormWindowState=states)


@pytest.mark.parametrize("fitted,limit", [(False, 300), (True, 960)])
def test_overlay_saves_the_frame_and_puts_it_back(fake_win32, fitted, limit):
    form = _form()
    ctrl = wto.WindowStyleController()
    ctrl.attach_window(_win(form))
    ctrl._fitted, ctrl._expanded_height = fitted, 960
    ctrl._save_frame(form, _forms_stub())
    assert ctrl.max_height == limit
    form.Height = 120
    ctrl._save_frame(form, _forms_stub())  # a repeated ON keeps the first frame
    ctrl._restore_frame(form, _forms_stub())
    call = fake_win32[-1]
    assert (call["x"], call["y"], call["cx"], call["cy"]) == (100, 50, 750, 300)
    assert call["flags"] & wto.SWP_NOACTIVATE
    assert ctrl.max_height is None


def test_overlay_fit_is_wired():
    run_py = Path("run.py").read_text(encoding="utf-8")
    assert 'bounds["max_height"] = _style_ctrl.max_height' in run_py
    app_js = Path("app/ui/js/app.js").read_text(encoding="utf-8")
    assert "fitLiveOverlayHeight(api, modalOpen)" in app_js
