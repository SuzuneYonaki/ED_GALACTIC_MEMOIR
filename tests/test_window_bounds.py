"""Window move/resize math and the single SetWindowPos path (no real window needed)."""
import os
import sys
import types
from pathlib import Path

import pytest

from app.services import win_tray_overlay as wto


def test_logical_to_physical_matches_window_creation_scale():
    # pywebview creates the window at int(logical * dpi / 96)
    for scale in (1.0, 1.25, 1.5, 2.0):
        assert wto.logical_to_physical(1024, scale) == int(1024 * scale)
        assert wto.logical_to_physical(640, scale) == int(640 * scale)


def test_outer_height_for_client_with_and_without_frame():
    assert wto.outer_height_for_client(212, 1.0, 39) == 251
    assert wto.outer_height_for_client(160, 1.0, 0) == 160  # borderless overlay
    assert wto.outer_height_for_client(161, 1.5, 0) == 242  # never cuts a pixel off
    assert wto.outer_height_for_client(160, 1.5, 58) == 298


class _FakeForm:
    def __init__(self, state="Normal"):
        self.WindowState = state
        self.Width = 1536
        self.Height = 960
        self.ClientSize = types.SimpleNamespace(Width=1520, Height=902)  # 58px frame
        self.Handle = types.SimpleNamespace(ToInt64=lambda: 1234)
        self.InvokeRequired = False


@pytest.fixture
def fake_win32(monkeypatch):
    if os.name != "nt":
        pytest.skip("WinForms window control is Windows only")

    calls = []

    class _User32:
        def GetDpiForWindow(self, hwnd):
            return 144  # 150%

        def SetWindowPos(self, hwnd, after, x, y, cx, cy, flags):
            calls.append({"x": x, "y": y, "cx": cx, "cy": cy, "flags": flags})
            return True

    state = types.SimpleNamespace(Normal="Normal", Maximized="Maximized", Minimized="Minimized")
    forms = types.ModuleType("System.Windows.Forms")
    forms.FormWindowState = state
    system = types.ModuleType("System")
    system.Action = lambda fn: fn
    system.Windows = types.ModuleType("System.Windows")
    system.Windows.Forms = forms
    clr = types.ModuleType("clr")
    clr.AddReference = lambda name: None

    for name, module in {
        "clr": clr,
        "System": system,
        "System.Windows": system.Windows,
        "System.Windows.Forms": forms,
    }.items():
        monkeypatch.setitem(sys.modules, name, module)
    monkeypatch.setattr(wto, "user32", _User32())
    return calls


def _win(form):
    return types.SimpleNamespace(native=form)


def test_resize_never_activates_and_keeps_position(fake_win32):
    wto.set_window_bounds(_win(_FakeForm()), height=200)
    call = fake_win32[-1]
    assert call["flags"] & wto.SWP_NOACTIVATE
    assert call["flags"] & wto.SWP_NOZORDER
    assert call["flags"] & wto.SWP_NOMOVE
    assert (call["cx"], call["cy"]) == (1536, 300)  # width kept, height scaled 150%


def test_logical_size_is_scaled_and_client_height_adds_frame(fake_win32):
    wto.set_window_bounds(_win(_FakeForm()), width=1024, height=640)
    assert (fake_win32[-1]["cx"], fake_win32[-1]["cy"]) == (1536, 960)
    wto.set_window_bounds(_win(_FakeForm()), client_height=212, dpr=1.5)
    assert fake_win32[-1]["cy"] == 318 + 58


def test_move_uses_physical_pixels(fake_win32):
    wto.set_window_bounds(_win(_FakeForm()), x=-1920, y=10)
    call = fake_win32[-1]
    assert (call["x"], call["y"]) == (-1920, 10)
    assert not call["flags"] & wto.SWP_NOMOVE


def test_maximized_window_is_left_alone_unless_restore(fake_win32):
    form = _FakeForm(state="Maximized")
    wto.set_window_bounds(_win(form), height=200)
    assert fake_win32 == []
    wto.set_window_bounds(_win(form), height=200, restore=True)
    assert form.WindowState == "Normal"
    assert len(fake_win32) == 1


def test_run_py_resizes_only_through_the_shared_function():
    run_py = Path("run.py").read_text(encoding="utf-8")
    assert "set_window_bounds(" in run_py
    assert "win.resize(" not in run_py
    assert "form.Size =" not in run_py


def test_layout_does_not_clip_or_pad_the_fitted_window():
    css = Path("app/ui/css/style.css").read_text(encoding="utf-8")
    assert "body.mode-live.live-overlay-active #center-header-collapsible" in css
    assert "body.mode-live:not(.live-view-is-open) #center-header-collapsible" in css
    assert ".addon-panels[hidden]" in css
