"""
overlay_adjust.py - Small clickable window to adjust the click-through overlay.

A native WinForms tool window that stays on top and, when clicked, does not take
focus from the game. It only reads and calls back into the app: every change goes
through the same functions the settings screen uses.
"""
import os
from typing import Callable, Optional

from app.services import window_placement as wp

# Replaced by the translations the web UI sends (i18n.js keys overlay_adjust_* / pin_anchor_*)
DEFAULT_LABELS = {
    "title": "オーバーレイ調整",
    "opacity": "不透明度",
    "pin": "位置を固定",
    "exit_overlay": "オーバーレイを解除",
    "tray_open": "調整窓を開く",
    "tray_close": "調整窓を閉じる",
    "top-left": "↖ 左上", "top-center": "↑ 中央上", "top-right": "↗ 右上",
    "middle-left": "← 左中", "center": "┼ 中央", "middle-right": "→ 右中",
    "bottom-left": "↙ 左下", "bottom-center": "↓ 中央下", "bottom-right": "↘ 右下",
}


class OverlayAdjust:
    """Opens, closes and feeds the adjustment window. All view work runs on the UI thread."""

    def __init__(self, *, run_ui: Callable, view_factory: Callable, get_state: Callable[[], dict],
                 set_opacity: Callable, set_placement: Callable, exit_overlay: Callable,
                 log_fn: Optional[Callable[[str], None]] = None):
        self._run_ui = run_ui
        self._view_factory = view_factory
        self._get_state = get_state
        self._set_opacity = set_opacity
        self._set_placement = set_placement
        self._exit_overlay = exit_overlay
        self._log_fn = log_fn
        self.labels = dict(DEFAULT_LABELS)
        self._view = None
        # True while the view is being filled, so that it does not echo changes back
        self._syncing = False

    @property
    def is_open(self) -> bool:
        return self._view is not None

    def tray_label(self) -> str:
        return self.labels["tray_close" if self.is_open else "tray_open"]

    def set_labels(self, labels) -> None:
        if not isinstance(labels, dict):
            return
        for key, text in labels.items():
            if key in DEFAULT_LABELS and isinstance(text, str) and text:
                self.labels[key] = text[:40]
        self._guarded(lambda: self._view and self._view.set_labels(self.labels))

    def toggle(self) -> None:
        self._guarded(lambda: self._close() if self.is_open else self._open())

    def close(self) -> None:
        self._guarded(self._close)

    def refresh(self) -> None:
        self._guarded(self._fill)

    def raise_window(self) -> None:
        """Puts the window back above the overlay, without activating it."""
        self._guarded(lambda: self._view and self._view.raise_window())

    # Called by the view
    def on_opacity(self, value) -> None:
        if not self._syncing:
            self._set_opacity(wp.clamp_opacity(value))

    def on_anchor(self, anchor: str) -> None:
        if not self._syncing:
            # Choosing a position means wanting the window pinned there
            self._set_placement({"anchor": anchor, "enabled": True})

    def on_pin(self, enabled: bool) -> None:
        if not self._syncing:
            self._set_placement({"enabled": bool(enabled)})

    def on_exit_overlay(self) -> None:
        self._exit_overlay()

    def on_closed(self) -> None:
        self._view = None

    def _open(self):
        if self._view is not None:
            return
        view = self._view_factory(self)
        self._view = view
        view.set_labels(self.labels)
        self._fill()
        view.show()

    def _close(self):
        view, self._view = self._view, None
        if view is not None:
            view.close()

    def _fill(self):
        if self._view is None:
            return
        state = self._get_state()
        self._syncing = True
        try:
            self._view.set_state(state)
        finally:
            self._syncing = False

    def _guarded(self, fn: Callable):
        def _run():
            try:
                fn()
            except Exception as exc:
                if self._log_fn:
                    self._log_fn(f"[OverlayAdjust Error] {exc!r}")

        self._run_ui(_run)


class WinFormsAdjustView:
    """The window itself. Create it on the UI thread only."""

    WIDTH, HEIGHT, MARGIN = 270, 236, 16

    def __init__(self, panel: OverlayAdjust, main_form=None):
        if os.name != "nt":
            raise RuntimeError("The adjustment window is Windows only")
        import ctypes
        from ctypes import wintypes

        import clr
        clr.AddReference("System.Windows.Forms")
        clr.AddReference("System.Drawing")
        import System.Drawing as Drawing
        import System.Windows.Forms as WinForms

        from app.services import win_tray_overlay as wto

        self._panel = panel
        self._drawing = Drawing
        self._wto = wto
        self._hwnd_type = wintypes.HWND
        scale = wto._window_scale(main_form) if main_form is not None else 1.0

        def place(control, x, y, w, h):
            control.SetBounds(int(x * scale), int(y * scale), int(w * scale), int(h * scale))
            self.form.Controls.Add(control)
            return control

        self.form = WinForms.Form()
        form = self.form
        form.FormBorderStyle = WinForms.FormBorderStyle.FixedToolWindow
        form.AutoScaleMode = getattr(WinForms.AutoScaleMode, "None")
        form.ShowInTaskbar = False
        form.StartPosition = WinForms.FormStartPosition.Manual
        form.ClientSize = Drawing.Size(int(self.WIDTH * scale), int(self.HEIGHT * scale))
        form.BackColor = Drawing.Color.FromArgb(18, 22, 30)
        form.ForeColor = Drawing.Color.FromArgb(226, 232, 240)
        work = (WinForms.Screen.FromControl(main_form) if main_form is not None
                else WinForms.Screen.PrimaryScreen).WorkingArea
        margin = int(self.MARGIN * scale)
        form.Location = Drawing.Point(work.Right - form.Width - margin, work.Bottom - form.Height - margin)

        self._opacity_label = place(WinForms.Label(), 10, 8, 250, 18)

        self.slider = WinForms.TrackBar()
        self.slider.AutoSize = False
        self.slider.Minimum, self.slider.Maximum = wp.OPACITY_MIN, wp.OPACITY_MAX
        self.slider.TickStyle = getattr(WinForms.TickStyle, "None")
        place(self.slider, 4, 28, 186, 30)

        self.number = WinForms.TextBox()
        self.number.MaxLength = 3
        self.number.TextAlign = WinForms.HorizontalAlignment.Right
        place(self.number, 196, 30, 44, 24)
        percent = place(WinForms.Label(), 244, 33, 22, 18)
        percent.Text = "%"

        self.pin = place(WinForms.CheckBox(), 10, 66, 250, 22)

        self.anchors = {}
        for index, anchor in enumerate(wp.ANCHORS):
            button = WinForms.Button()
            button.FlatStyle = WinForms.FlatStyle.Flat
            place(button, 10 + (index % 3) * 84, 92 + (index // 3) * 32, 82, 30)
            button.Click += lambda s, e, a=anchor: panel.on_anchor(a)
            self.anchors[anchor] = button

        self.exit_button = WinForms.Button()
        self.exit_button.FlatStyle = WinForms.FlatStyle.Flat
        place(self.exit_button, 10, 196, 250, 30)

        def slid(sender, args):
            self.number.Text = str(self.slider.Value)
            panel.on_opacity(self.slider.Value)

        def typed(sender, args):
            # Only values already in range are taken over while typing
            text = str(self.number.Text)
            if text.isdigit() and wp.OPACITY_MIN <= int(text) <= wp.OPACITY_MAX:
                self.slider.Value = int(text)

        def settle(sender, args):
            text = str(self.number.Text)
            if text.isdigit():
                self.slider.Value = wp.clamp_opacity(text)
            self.number.Text = str(self.slider.Value)

        def key_down(sender, args):
            if args.KeyCode == WinForms.Keys.Enter:
                args.SuppressKeyPress = True
                settle(sender, args)

        self.slider.ValueChanged += slid
        self.number.TextChanged += typed
        self.number.Leave += settle
        self.number.KeyDown += key_down
        # Typing needs keyboard focus, which a click alone does not give this window
        self.number.MouseDown += lambda s, e: form.Activate()
        self.pin.CheckedChanged += lambda s, e: panel.on_pin(self.pin.Checked)
        self.exit_button.Click += lambda s, e: panel.on_exit_overlay()
        form.FormClosed += lambda s, e: panel.on_closed()
        self._user32 = ctypes.windll.user32
        self._keep_unactivated()

    def _keep_unactivated(self):
        """Clicks must not take focus from the game. WinForms rebuilds the window
        styles on some changes (the title, for one), so this is re-applied."""
        hwnd = self._hwnd_type(int(self.form.Handle.ToInt64()))
        GWL_EXSTYLE, WS_EX_NOACTIVATE = -20, 0x08000000
        style = self._user32.GetWindowLongW(hwnd, GWL_EXSTYLE)
        self._user32.SetWindowLongW(hwnd, GWL_EXSTYLE, style | WS_EX_NOACTIVATE)

    def show(self):
        self._keep_unactivated()
        self.form.Show()
        self._keep_unactivated()
        self.raise_window()

    def close(self):
        self.form.Close()
        self.form.Dispose()

    def raise_window(self):
        wto = self._wto
        wto.user32.SetWindowPos(
            self._hwnd_type(int(self.form.Handle.ToInt64())), self._hwnd_type(wto.HWND_TOPMOST),
            0, 0, 0, 0, wto.SWP_NOMOVE | wto.SWP_NOSIZE | wto.SWP_NOACTIVATE,
        )

    def set_labels(self, labels: dict):
        self.form.Text = labels["title"]
        self._opacity_label.Text = labels["opacity"]
        self.pin.Text = labels["pin"]
        self.exit_button.Text = labels["exit_overlay"]
        for anchor, button in self.anchors.items():
            button.Text = labels[anchor]
        self._keep_unactivated()

    def set_state(self, state: dict):
        opacity = state["opacity"]
        if self.slider.Value != opacity:
            self.slider.Value = opacity
        # Leave what is being typed alone
        if not self.number.Focused:
            self.number.Text = str(opacity)
        placement = state["placement"]
        self.pin.Checked = bool(placement["enabled"])
        color = self._drawing.Color
        for anchor, button in self.anchors.items():
            active = placement["enabled"] and placement["anchor"] == anchor
            button.BackColor = color.FromArgb(150, 80, 20) if active else color.FromArgb(32, 40, 54)
        self.exit_button.Enabled = bool(state["overlay"])
