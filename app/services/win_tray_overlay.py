"""
win_tray_overlay.py - Windows WinForms Always-on-Top, Click-through Overlay,
and System Tray Icon controller for pywebview (zero external dependencies).
"""
import math
import os
import threading
from pathlib import Path
from typing import Callable, Optional

from app.services import window_placement as wp

if os.name == "nt":
    import ctypes
    from ctypes import wintypes
    user32 = ctypes.windll.user32
    user32.GetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int]
    user32.GetWindowLongW.restype = ctypes.c_long
    user32.SetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int, ctypes.c_long]
    user32.SetWindowLongW.restype = ctypes.c_long
    user32.SetWindowPos.argtypes = [
        wintypes.HWND, wintypes.HWND,
        ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int,
        ctypes.c_uint,
    ]
    user32.SetWindowPos.restype = wintypes.BOOL
    user32.GetDpiForWindow.argtypes = [wintypes.HWND]
    user32.GetDpiForWindow.restype = ctypes.c_uint
    user32.GetWindowRect.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.RECT)]
    user32.GetWindowRect.restype = wintypes.BOOL
    GWL_EXSTYLE = -20
    WS_EX_TRANSPARENT = 0x00000020
    HWND_TOPMOST = -1
    HWND_NOTOPMOST = -2
    SWP_NOSIZE = 0x0001
    SWP_NOMOVE = 0x0002
    SWP_NOZORDER = 0x0004
    SWP_NOACTIVATE = 0x0010
    SWP_FRAMECHANGED = 0x0020
    SWP_SHOWWINDOW = 0x0040

# Lowest window height (logical px) while the overlay is on
OVERLAY_MIN_HEIGHT = 60
# Shrinks of up to this much (logical px) are not worth moving the overlay for
OVERLAY_DEAD_BAND = 12
# A window at least this tall (logical px) counts as expanded, not fitted to its header
EXPANDED_MIN_HEIGHT = 440
# Height the LIVE window is created with (logical px)
DEFAULT_EXPANDED_HEIGHT = 640
# At exactly 1.0 WinForms drops the layered style, which click-through needs
OVERLAY_MAX_OPACITY = 254.5 / 255.0


def _run_on_ui_thread(win, fn: Callable[[], None]):
    """Schedules fn on the WinForms UI thread via BrowserForm.BeginInvoke."""
    if win is None:
        return
    form = getattr(win, "native", None)
    if form is None:
        return
    try:
        import clr
        clr.AddReference("System")
        from System import Action
        if getattr(form, "InvokeRequired", False):
            form.BeginInvoke(Action(fn))
        else:
            fn()
    except Exception:
        try:
            fn()
        except Exception:
            pass


def logical_to_physical(value: float, scale: float) -> int:
    """Logical (96 DPI) pixels to the physical pixels WinForms works in."""
    return int(round(value * scale))


def outer_height_for_client(client_css: float, dpr: float, frame_height: int) -> int:
    """Physical window height whose client area holds client_css CSS pixels.

    frame_height is the title bar and borders in physical pixels (0 when borderless).
    """
    return int(math.ceil(client_css * dpr - 1e-6)) + max(0, int(frame_height))


def overlay_form_opacity(opacity: float) -> float:
    """The Form.Opacity to use for a wanted overlay opacity (0..1)."""
    return max(wp.OPACITY_MIN / 100.0, min(OVERLAY_MAX_OPACITY, float(opacity)))


def _window_scale(form) -> float:
    try:
        dpi = user32.GetDpiForWindow(wintypes.HWND(int(form.Handle.ToInt64())))
        return dpi / 96.0 if dpi else 1.0
    except Exception:
        return 1.0


def _screens():
    import System.Windows.Forms as WinForms

    def rect(r):
        return wp.Rect(int(r.X), int(r.Y), int(r.Width), int(r.Height))

    return [
        wp.Monitor(str(s.DeviceName), rect(s.Bounds), rect(s.WorkingArea), bool(s.Primary))
        for s in WinForms.Screen.AllScreens
    ]


def _form_rect(form) -> "wp.Rect":
    return wp.Rect(int(form.Left), int(form.Top), int(form.Width), int(form.Height))


def _frame_insets(form):
    """Invisible resize border around the window (left, top, right, bottom)."""
    try:
        if form.Height == form.ClientSize.Height:  # borderless overlay
            return wp.NO_INSETS
        hwnd = wintypes.HWND(int(form.Handle.ToInt64()))
        outer, shown = wintypes.RECT(), wintypes.RECT()
        DWMWA_EXTENDED_FRAME_BOUNDS = 9
        if not user32.GetWindowRect(hwnd, ctypes.byref(outer)):
            return wp.NO_INSETS
        if ctypes.windll.dwmapi.DwmGetWindowAttribute(
            hwnd, DWMWA_EXTENDED_FRAME_BOUNDS, ctypes.byref(shown), ctypes.sizeof(shown)
        ) != 0:
            return wp.NO_INSETS
        insets = (shown.left - outer.left, shown.top - outer.top,
                  outer.right - shown.right, outer.bottom - shown.bottom)
        return insets if all(0 <= v <= 64 for v in insets) else wp.NO_INSETS
    except Exception:
        return wp.NO_INSETS


def current_monitor_id(win) -> str:
    """Identifier of the monitor the window is on ('' when it cannot be told)."""
    try:
        form = getattr(win, "native", None)
        if os.name != "nt" or form is None:
            return ""
        import clr
        clr.AddReference("System.Windows.Forms")
        return wp.monitor_of(_screens(), _form_rect(form)).id
    except Exception:
        return ""


def watch_window_drag(win, on_drag_end: Callable) -> None:
    """Calls on_drag_end(monitors, start_rect, end_rect, insets) after a manual move or resize.

    Programmatic SetWindowPos calls do not raise these WinForms events.
    """
    if os.name != "nt" or win is None:
        return

    def _attach():
        import clr
        clr.AddReference("System.Windows.Forms")
        import System.Windows.Forms as WinForms

        form = getattr(win, "native", None)
        if form is None:
            return
        began = {}

        def _begin(sender, args):
            began["rect"] = _form_rect(form)

        def _end(sender, args):
            start = began.pop("rect", None)
            if start is None or form.WindowState != WinForms.FormWindowState.Normal:
                return
            try:
                on_drag_end(_screens(), start, _form_rect(form), _frame_insets(form))
            except Exception:
                pass

        form.ResizeBegin += _begin
        form.ResizeEnd += _end

    _run_on_ui_thread(win, _attach)


def set_window_bounds(win, *, x=None, y=None, width=None, height=None,
                      client_height=None, dpr: float = 1.0, restore: bool = False,
                      placement: Optional[dict] = None, outer=None,
                      max_height: Optional[int] = None,
                      on_resize: Optional[Callable[[int, float], None]] = None) -> bool:
    """The one place that moves or resizes the app window. Never takes focus.

    x / y are physical screen pixels, width / height logical pixels, client_height
    CSS pixels (dpr = window.devicePixelRatio). Omitted values are left as they are.
    A maximized or minimized window is left alone unless restore is set.
    With an enabled placement (and no x / y), the position comes from its anchor.
    outer is a (width, height) in physical pixels. max_height (physical) marks an
    overlay fit: the height is kept within it and nothing happens if nothing changes.
    on_resize(old_height, scale) is called before the height changes.
    """
    if os.name != "nt" or win is None:
        return False

    def _apply():
        import clr
        clr.AddReference("System.Windows.Forms")
        import System.Windows.Forms as WinForms

        form = getattr(win, "native", None)
        if form is None:
            return
        if form.WindowState != WinForms.FormWindowState.Normal:
            if not restore:
                return
            form.WindowState = WinForms.FormWindowState.Normal

        scale = _window_scale(form)
        new_w = form.Width if width is None else logical_to_physical(width, scale)
        if client_height is not None:
            frame_h = form.Height - form.ClientSize.Height
            new_h = outer_height_for_client(client_height, dpr, frame_h)
        elif height is not None:
            new_h = logical_to_physical(height, scale)
        else:
            new_h = form.Height
        if outer is not None:
            new_w, new_h = outer
        if max_height is not None:
            new_h = wp.overlay_fit_height(
                new_h, form.MinimumSize.Height, max_height, form.Height,
                logical_to_physical(OVERLAY_DEAD_BAND, scale),
            )

        flags = SWP_NOZORDER | SWP_NOACTIVATE
        new_x, new_y = x, y
        if (x is None or y is None) and placement and placement.get("enabled"):
            monitor = wp.select_monitor(_screens(), placement["monitor"])
            minimum = form.MinimumSize
            new_x, new_y, new_w, new_h = wp.place(
                wp.reference_area(monitor, placement["area"]), placement["anchor"],
                (new_w, new_h), (placement["offset_x"], placement["offset_y"]),
                (minimum.Width, minimum.Height), _frame_insets(form),
            )
        if max_height is not None and (new_w, new_h) == (form.Width, form.Height) and (
                new_x is None or new_y is None or (new_x, new_y) == (form.Left, form.Top)):
            return
        if on_resize is not None and new_h != form.Height:
            on_resize(form.Height, scale)
        if new_x is None or new_y is None:
            flags |= SWP_NOMOVE
            new_x = new_y = 0
        user32.SetWindowPos(
            wintypes.HWND(int(form.Handle.ToInt64())), None,
            int(new_x), int(new_y), int(new_w), int(new_h), flags,
        )

    _run_on_ui_thread(win, _apply)
    return True


class WindowStyleController:
    """Manages always-on-top pinning and borderless transparent click-through overlay."""

    def __init__(self, log_fn: Optional[Callable[[str], None]] = None):
        self._win = None
        self._log_fn = log_fn
        self.is_pinned: bool = False
        self.is_overlay: bool = False
        self._saved_min_size = None
        # Wanted opacity of the overlay (0..1)
        self.overlay_opacity: float = wp.OPACITY_DEFAULT / 100.0
        # The window as it was before the overlay: (rect, was_maximized)
        self._saved_frame = None
        # Overlay height limit in physical pixels (None while the overlay is off)
        self.max_height: Optional[int] = None
        # True while the normal window has auto-shrunk to its content
        self._fitted = False
        self._expanded_height: Optional[int] = None
        # Called on the UI thread once the overlay has been applied
        self.on_overlay_applied: Optional[Callable[[], None]] = None
        # Called on the UI thread once the window is back to normal
        self.on_overlay_restored: Optional[Callable[[], None]] = None
        # Called on the UI thread after either of the two
        self.on_overlay_changed: Optional[Callable[[], None]] = None

    def _log(self, msg: str):
        if self._log_fn:
            try:
                self._log_fn(msg)
            except Exception:
                pass

    def attach_window(self, win):
        self._win = win

    def note_fit(self, old_height: int, scale: float):
        """The normal window is about to be fitted to its content."""
        if not self._fitted and old_height >= logical_to_physical(EXPANDED_MIN_HEIGHT, scale):
            self._expanded_height = old_height
        self._fitted = True

    def note_expanded(self):
        """The user or the app gave the window a height of its own."""
        self._fitted = False

    def _save_frame(self, form, WinForms):
        """Remembers the window before the overlay and takes its height as the limit."""
        if self._saved_frame is not None:
            return
        maximized = form.WindowState == WinForms.FormWindowState.Maximized
        if maximized:
            # A maximized window cannot be resized: overlay the work area instead
            area = wp.monitor_of(_screens(), _form_rect(form)).work
            form.WindowState = WinForms.FormWindowState.Normal
            rect = _form_rect(form)
        else:
            area = rect = _form_rect(form)
        self._saved_frame = (rect, maximized)
        expanded = self._expanded_height or logical_to_physical(
            DEFAULT_EXPANDED_HEIGHT, _window_scale(form))
        self.max_height = wp.overlay_max_height(area.h, self._fitted and not maximized, expanded)
        if maximized:
            set_window_bounds(self._win, x=area.x, y=area.y, outer=(area.w, area.h))

    def _restore_frame(self, form, WinForms):
        if self._saved_frame is None:
            return
        rect, maximized = self._saved_frame
        self._saved_frame = None
        self.max_height = None
        set_window_bounds(self._win, x=rect.x, y=rect.y, outer=(rect.w, rect.h))
        if maximized:
            form.WindowState = WinForms.FormWindowState.Maximized

    def set_always_on_top(self, enabled: bool) -> bool:
        self.is_pinned = bool(enabled)
        if os.name != "nt" or self._win is None:
            return True

        def _apply():
            form = getattr(self._win, "native", None)
            if form is None:
                return
            top_flag = bool(self.is_pinned or self.is_overlay)
            form.TopMost = False
            form.TopMost = top_flag
            try:
                hwnd_val = int(form.Handle.ToInt64())
                z_after = HWND_TOPMOST if top_flag else HWND_NOTOPMOST
                user32.SetWindowPos(
                    wintypes.HWND(hwnd_val), wintypes.HWND(z_after),
                    0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE
                )
            except Exception:
                pass
            self._log(f"[WindowStyle] TopMost={form.TopMost}")

        _run_on_ui_thread(self._win, _apply)
        return True

    def set_overlay_opacity(self, percent) -> bool:
        """Takes effect at once while the overlay is on; the normal window stays opaque."""
        self.overlay_opacity = wp.clamp_opacity(percent) / 100.0
        if os.name != "nt" or self._win is None:
            return True

        def _apply():
            form = getattr(self._win, "native", None)
            if form is None or not self.is_overlay:
                return
            try:
                form.Opacity = overlay_form_opacity(self.overlay_opacity)
            except Exception as exc:
                self._log(f"[WindowStyle Error] {exc!r}")

        _run_on_ui_thread(self._win, _apply)
        return True

    def set_overlay_mode(self, enabled: bool, alpha: Optional[int] = None) -> bool:
        self.is_overlay = bool(enabled)
        if alpha is not None:
            self.overlay_opacity = float(alpha) / 255.0
        if os.name != "nt" or self._win is None:
            return True

        def _apply():
            try:
                import clr
                clr.AddReference("System.Windows.Forms")
                import System.Windows.Forms as WinForms

                form = getattr(self._win, "native", None)
                if form is None:
                    self._log("[WindowStyle] set_overlay_mode skipped: form is None")
                    return

                if self.is_overlay:
                    if form.WindowState == WinForms.FormWindowState.Minimized:
                        form.WindowState = WinForms.FormWindowState.Normal
                    self._save_frame(form, WinForms)
                    form.ShowInTaskbar = False
                    form.FormBorderStyle = getattr(WinForms.FormBorderStyle, "None")
                    # The overlay is only as tall as its content, below the normal minimum
                    import System.Drawing as Drawing
                    if self._saved_min_size is None:
                        self._saved_min_size = form.MinimumSize
                    form.MinimumSize = Drawing.Size(
                        self._saved_min_size.Width,
                        logical_to_physical(OVERLAY_MIN_HEIGHT, _window_scale(form)),
                    )
                    form.Opacity = overlay_form_opacity(self.overlay_opacity)
                    form.TopMost = False
                    form.TopMost = True
                    hwnd_val = int(form.Handle.ToInt64())
                    hwnd = wintypes.HWND(hwnd_val)
                    cur_ex = user32.GetWindowLongW(hwnd, GWL_EXSTYLE)
                    user32.SetWindowLongW(hwnd, GWL_EXSTYLE, cur_ex | WS_EX_TRANSPARENT)
                    ok = user32.SetWindowPos(
                        hwnd, wintypes.HWND(HWND_TOPMOST),
                        0, 0, 0, 0,
                        SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_FRAMECHANGED | SWP_SHOWWINDOW,
                    )
                    self._log(f"[WindowStyle] Overlay ON applied (opacity={form.Opacity:.2f}, hwnd={hwnd_val}, topmost_ok={bool(ok)})")

                    def _reassert_topmost():
                        if not self.is_overlay:
                            return
                        f = getattr(self._win, "native", None)
                        if f is None:
                            return
                        try:
                            f.TopMost = True
                            h = wintypes.HWND(int(f.Handle.ToInt64()))
                            user32.SetWindowPos(
                                h, wintypes.HWND(HWND_TOPMOST),
                                0, 0, 0, 0,
                                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW,
                            )
                        except Exception:
                            pass

                    threading.Timer(0.15, lambda: _run_on_ui_thread(self._win, _reassert_topmost)).start()
                    if self.on_overlay_applied is not None:
                        self.on_overlay_applied()
                    if self.on_overlay_changed is not None:
                        self.on_overlay_changed()
                else:
                    hwnd_val = int(form.Handle.ToInt64())
                    hwnd = wintypes.HWND(hwnd_val)
                    cur_ex = user32.GetWindowLongW(hwnd, GWL_EXSTYLE)
                    user32.SetWindowLongW(hwnd, GWL_EXSTYLE, cur_ex & ~WS_EX_TRANSPARENT)
                    form.FormBorderStyle = WinForms.FormBorderStyle.Sizable
                    if self._saved_min_size is not None:
                        form.MinimumSize = self._saved_min_size
                        self._saved_min_size = None
                    form.Opacity = 1.0
                    form.ShowInTaskbar = True
                    form.TopMost = bool(self.is_pinned)
                    z_after = HWND_TOPMOST if self.is_pinned else HWND_NOTOPMOST
                    user32.SetWindowPos(
                        wintypes.HWND(int(form.Handle.ToInt64())),
                        wintypes.HWND(z_after),
                        0, 0, 0, 0,
                        SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_FRAMECHANGED,
                    )
                    self._restore_frame(form, WinForms)
                    if self.on_overlay_restored is not None:
                        self.on_overlay_restored()
                    if self.on_overlay_changed is not None:
                        self.on_overlay_changed()
                    self._log(f"[WindowStyle] Overlay OFF applied (hwnd={hwnd_val})")
            except Exception as exc:
                self._log(f"[WindowStyle Error] {exc!r}")

        _run_on_ui_thread(self._win, _apply)
        return True


class WinTrayIcon:
    """WinForms NotifyIcon running directly on the pywebview UI thread."""

    def __init__(
        self,
        tooltip: str = "ED GALACTIC MEMOIR LIVE",
        icon_path: Optional[Path] = None,
        on_restore: Optional[Callable[[], None]] = None,
        on_exit_overlay: Optional[Callable[[], None]] = None,
        on_quit: Optional[Callable[[], None]] = None,
        log_fn: Optional[Callable[[str], None]] = None,
        on_toggle_adjust: Optional[Callable[[], None]] = None,
        adjust_label: Optional[Callable[[], str]] = None,
    ):
        self.on_toggle_adjust = on_toggle_adjust
        self.adjust_label = adjust_label
        self.tooltip = tooltip[:63]
        self.icon_path = icon_path
        self.on_restore = on_restore
        self.on_exit_overlay = on_exit_overlay
        self.on_quit = on_quit
        self._log_fn = log_fn
        self._win = None
        self._notify_icon = None
        self._menu = None
        self._started = False
        self._last_error = None

    def attach_window(self, win):
        self._win = win

    def ensure_started(self):
        if os.name != "nt" or self._win is None:
            return
        if self._started and self._notify_icon is not None:
            _run_on_ui_thread(self._win, lambda: setattr(self._notify_icon, "Visible", True))
            return

        self._started = True

        def _create():
            try:
                import clr
                clr.AddReference("System.Windows.Forms")
                clr.AddReference("System.Drawing")
                import System.Windows.Forms as WinForms
                import System.Drawing as Drawing

                if self._notify_icon is not None:
                    self._notify_icon.Visible = True
                    return

                ni = WinForms.NotifyIcon()
                ni.Text = self.tooltip
                if self.icon_path and Path(self.icon_path).exists():
                    try:
                        ni.Icon = Drawing.Icon(str(Path(self.icon_path).resolve()))
                    except Exception:
                        ni.Icon = Drawing.SystemIcons.Application
                else:
                    ni.Icon = Drawing.SystemIcons.Application

                menu = WinForms.ContextMenuStrip()

                item_restore = WinForms.ToolStripMenuItem("LIVE ウィンドウを表示 / 復帰")
                item_restore.Click += lambda s, e: self._dispatch(self.on_restore)
                menu.Items.Add(item_restore)

                item_overlay = WinForms.ToolStripMenuItem("オーバーレイ解除 (通常操作へ)")
                item_overlay.Click += lambda s, e: self._dispatch(self.on_exit_overlay)
                menu.Items.Add(item_overlay)

                if self.on_toggle_adjust is not None and self.adjust_label is not None:
                    item_adjust = WinForms.ToolStripMenuItem(self.adjust_label())
                    item_adjust.Click += lambda s, e: self._dispatch(self.on_toggle_adjust)
                    menu.Items.Add(item_adjust)
                    # The text depends on the language and on whether the window is open
                    menu.Opening += lambda s, e: setattr(item_adjust, "Text", self.adjust_label())

                menu.Items.Add(WinForms.ToolStripSeparator())

                item_quit = WinForms.ToolStripMenuItem("終了 (Exit)")
                item_quit.Click += lambda s, e: self._dispatch(self.on_quit)
                menu.Items.Add(item_quit)

                def _on_mouse_click(sender, args):
                    if args.Button == WinForms.MouseButtons.Left:
                        self._dispatch(self.on_restore)

                ni.MouseClick += _on_mouse_click
                ni.ContextMenuStrip = menu
                ni.Visible = True
                self._menu = menu
                self._notify_icon = ni
                if self._log_fn:
                    self._log_fn(f"[WinTray] NotifyIcon created and visible={ni.Visible}")
            except Exception as exc:
                self._last_error = repr(exc)
                if self._log_fn:
                    self._log_fn(f"[WinTray Error] {exc!r}")

        _run_on_ui_thread(self._win, _create)

    def _dispatch(self, cb: Optional[Callable[[], None]]):
        if cb:
            threading.Thread(target=cb, daemon=True).start()

    def stop(self):
        if os.name != "nt" or self._win is None or self._notify_icon is None:
            return

        def _cleanup():
            try:
                if self._notify_icon is not None:
                    self._notify_icon.Visible = False
                    self._notify_icon.Dispose()
            except Exception:
                pass
            self._notify_icon = None
            self._started = False

        _run_on_ui_thread(self._win, _cleanup)
