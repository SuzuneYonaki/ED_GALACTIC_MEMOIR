"""Window placement math, saved settings, drag handling and its wiring (no real window needed)."""
import json
import types
from pathlib import Path

import pytest

from app.services import win_tray_overlay as wto
from app.services import window_placement as wp
from test_window_bounds import _FakeForm, _win, fake_win32  # noqa: F401  (fixture)

AREA = wp.Rect(0, 0, 1920, 1040)
PRIMARY = wp.Monitor("DISPLAY1", wp.Rect(0, 0, 1920, 1080), AREA, True)
# A monitor left of and above the primary one: negative coordinates
LEFT = wp.Monitor("DISPLAY2", wp.Rect(-1280, -200, 1280, 1024), wp.Rect(-1280, -200, 1280, 984), False)
INSETS = (7, 0, 7, 7)


def _prefs(**kw):
    return wp.normalize(kw)


@pytest.mark.parametrize("anchor,expected", [
    ("top-left", (10, 20)), ("top-center", (770, 20)), ("top-right", (1510, 20)),
    ("middle-left", (10, 440)), ("center", (770, 440)), ("middle-right", (1510, 440)),
    ("bottom-left", (10, 820)), ("bottom-center", (770, 820)), ("bottom-right", (1510, 820)),
])
def test_nine_anchors(anchor, expected):
    rect = wp.place(AREA, anchor, (400, 200), (10, 20))
    assert (rect.x, rect.y, rect.w, rect.h) == (*expected, 400, 200)
    assert wp.offsets_from_rect(AREA, anchor, rect) == (10, 20)


def test_center_anchor_grows_symmetrically_without_drift():
    mid = []
    for height in (160, 301, 160, 420, 160):
        rect = wp.place(AREA, "center", (500, height))
        mid.append(rect.y + rect.h / 2)
    assert max(mid) - min(mid) <= 0.5
    assert wp.place(AREA, "bottom-left", (500, 160)).y == 880
    assert wp.place(AREA, "bottom-left", (500, 420)).y == 620  # bottom edge stays


def test_invisible_frame_is_not_counted_as_margin():
    rect = wp.place(AREA, "bottom-right", (514, 207), insets=INSETS)
    assert (rect.x + rect.w - 7, rect.y + rect.h - 7) == (1920, 1040)
    assert wp.offsets_from_rect(AREA, "bottom-right", rect, INSETS) == (0, 0)


def test_size_is_clamped_to_minimum_and_area():
    assert wp.place(AREA, "top-left", (100, 40), min_size=(500, 180))[2:] == (500, 180)
    assert wp.place(AREA, "top-left", (100, 40), min_size=(500, 60))[2:] == (500, 60)
    assert wp.place(AREA, "center", (3000, 3000)) == wp.Rect(0, 0, 1920, 1040)


def test_position_is_kept_inside_the_area_with_negative_coordinates():
    area = wp.reference_area(LEFT, "workarea")
    assert wp.place(area, "top-left", (400, 200), (-50, -50))[:2] == (-1280, -200)
    assert wp.place(area, "bottom-right", (400, 200))[:2] == (-400, 584)
    assert wp.place(area, "bottom-right", (400, 200), (9999, 9999))[:2] == (-1280, -200)


def test_missing_monitor_falls_back_to_primary():
    assert wp.select_monitor([LEFT, PRIMARY], "DISPLAY2") is LEFT
    assert wp.select_monitor([LEFT, PRIMARY], "DISPLAY9") is PRIMARY
    assert wp.monitor_of([LEFT, PRIMARY], wp.Rect(-600, 0, 400, 200)) is LEFT
    assert wp.monitor_of([LEFT, PRIMARY], wp.Rect(9000, 9000, 400, 200)) is PRIMARY
    assert wp.reference_area(PRIMARY, "screen").h == 1080


def test_old_prefs_file_keeps_working(tmp_path):
    path = tmp_path / "window_prefs.json"
    path.write_text('{"close_behavior": "tray"}', encoding="utf-8")
    assert wp.load_placement(path, "live") == wp.DEFAULT_PLACEMENT
    assert wp.DEFAULT_PLACEMENT["enabled"] is False and wp.DEFAULT_PLACEMENT["snap"] == 0

    wp.save_placement(path, "live", _prefs(enabled=True, anchor="center", snap=10))
    wp.save_placement(path, "explorer", _prefs(anchor="bottom-right"))
    data = json.loads(path.read_text(encoding="utf-8"))
    assert data["close_behavior"] == "tray"
    assert wp.load_placement(path, "live")["anchor"] == "center"
    assert wp.load_placement(path, "explorer")["anchor"] == "bottom-right"
    assert wp.load_placement(path, "explorer")["enabled"] is False


@pytest.mark.parametrize("content", [None, "", "{broken", "[1]", '{"placement": 5}',
                                     '{"placement": {"live": "x"}}'])
def test_missing_or_broken_prefs_give_defaults(tmp_path, content):
    path = tmp_path / "window_prefs.json"
    if content is not None:
        path.write_text(content, encoding="utf-8")
    assert wp.load_placement(path, "live") == wp.DEFAULT_PLACEMENT


def test_invalid_values_are_ignored():
    got = _prefs(enabled="yes", anchor="nowhere", area=3, offset_x="abc", offset_y=1e9, snap=7)
    assert got == dict(wp.DEFAULT_PLACEMENT, offset_y=wp.MAX_OFFSET)


def test_new_preset_drops_drag_offsets_but_keeps_typed_margins():
    typed = wp.apply_patch(_prefs(), {"offset_x": 20, "offset_y": 30})
    assert wp.apply_patch(typed, {"anchor": "bottom-right"})["offset_x"] == 20
    dragged = _prefs(offset_x=900, offset_y=500, dragged=True)
    after = wp.apply_patch(dragged, {"anchor": "bottom-right"})
    assert (after["offset_x"], after["offset_y"], after["dragged"]) == (0, 0, False)
    assert wp.apply_patch(dragged, {"enabled": True})["offset_x"] == 900


def test_drag_stores_offsets_so_the_next_fit_keeps_the_window_there():
    prefs = _prefs(enabled=True, anchor="bottom-right")
    start, end = wp.Rect(1520, 840, 400, 200), wp.Rect(603, 311, 400, 200)
    updated, moved = wp.drag_end(prefs, [PRIMARY, LEFT], start, end)
    assert moved is None and updated["dragged"] and updated["monitor"] == "DISPLAY1"
    assert (updated["offset_x"], updated["offset_y"]) == (917, 529)
    refit = wp.place(AREA, "bottom-right", (400, 200), (917, 529))
    assert refit == end


def test_drag_to_another_monitor_is_remembered():
    prefs = _prefs(enabled=True)
    updated, _ = wp.drag_end(prefs, [PRIMARY, LEFT], wp.Rect(0, 0, 400, 200),
                             wp.Rect(-1000, -100, 400, 200))
    assert (updated["monitor"], updated["offset_x"], updated["offset_y"]) == ("DISPLAY2", 280, 100)


@pytest.mark.parametrize("step,expected", [(5, (605, 310)), (10, (600, 310))])
def test_drag_snaps_before_taking_offsets(step, expected):
    prefs = _prefs(enabled=True, snap=step)
    updated, moved = wp.drag_end(prefs, [PRIMARY], wp.Rect(0, 0, 400, 200),
                                 wp.Rect(603, 311, 400, 200))
    assert moved[:2] == expected
    assert (updated["offset_x"], updated["offset_y"]) == expected


def test_snap_alone_moves_but_saves_nothing():
    updated, moved = wp.drag_end(_prefs(snap=10), [PRIMARY], wp.Rect(0, 0, 400, 200),
                                 wp.Rect(603, 311, 400, 200))
    assert updated is None and moved[:2] == (600, 310)


def test_drag_off_the_edge_is_pulled_back_when_pinned():
    updated, moved = wp.drag_end(_prefs(enabled=True), [PRIMARY], wp.Rect(0, 0, 400, 200),
                                 wp.Rect(-90, 40, 400, 200))
    assert moved[:2] == (0, 40) and updated["offset_x"] == 0


def test_nothing_happens_when_off_or_not_moved():
    a, b = wp.Rect(0, 0, 400, 200), wp.Rect(603, 311, 400, 200)
    assert wp.drag_end(_prefs(), [PRIMARY], a, b) is None
    assert wp.drag_end(_prefs(enabled=True, snap=10), [PRIMARY], a, a) is None


def test_resize_with_placement_keeps_the_anchor_and_never_activates(fake_win32, monkeypatch):
    monkeypatch.setattr(wto, "_screens", lambda: [PRIMARY])
    monkeypatch.setattr(wto, "_frame_insets", lambda form: wp.NO_INSETS)
    form = _FakeForm()
    form.MinimumSize = types.SimpleNamespace(Width=750, Height=90)
    wto.set_window_bounds(_win(form), client_height=212, dpr=1.5,
                          placement=_prefs(enabled=True, anchor="bottom-right"))
    call = fake_win32[-1]
    assert (call["x"], call["y"], call["cx"], call["cy"]) == (1920 - 1536, 1040 - 376, 1536, 376)
    assert call["flags"] & wto.SWP_NOACTIVATE
    assert not call["flags"] & wto.SWP_NOMOVE


def test_disabled_placement_changes_nothing(fake_win32):
    wto.set_window_bounds(_win(_FakeForm()), height=200, placement=_prefs(anchor="center"))
    assert fake_win32[-1]["flags"] & wto.SWP_NOMOVE


def test_ui_and_wiring():
    modals = Path("app/ui/components/modals.html").read_text(encoding="utf-8")
    assert modals.count("data-pin-anchor=") == len(wp.ANCHORS)
    for anchor in wp.ANCHORS:
        assert f'data-pin-anchor="{anchor}"' in modals
    assert modals.index("cb-setting-live-overlay") < modals.index("cb-setting-live-pin")
    assert modals.index("cb-setting-live-pin") < modals.index("setting-live-close-behavior")

    css = Path("app/ui/css/style.css").read_text(encoding="utf-8")
    assert "body.mode-live .live-placement-card" in css

    run_py = Path("run.py").read_text(encoding="utf-8")
    assert "watch_window_drag(window, _on_drag_end)" in run_py
    assert "_style_ctrl.on_overlay_applied = _apply_placement" in run_py

    api_py = Path("app/server/api.py").read_text(encoding="utf-8")
    assert "/api/window/placement/apply" in api_py
