"""
win_tray_overlay.py - Windows WinForms Always-on-Top, Click-through Overlay,
and System Tray Icon controller for pywebview (zero external dependencies).
"""
import os
import threading
from pathlib import Path
from typing import Callable, Optional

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


class WindowStyleController:
    """Manages always-on-top pinning and borderless transparent click-through overlay."""

    def __init__(self, log_fn: Optional[Callable[[str], None]] = None):
        self._win = None
        self._log_fn = log_fn
        self.is_pinned: bool = False
        self.is_overlay: bool = False

    def _log(self, msg: str):
        if self._log_fn:
            try:
                self._log_fn(msg)
            except Exception:
                pass

    def attach_window(self, win):
        self._win = win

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

    def set_overlay_mode(self, enabled: bool, alpha: int = 205) -> bool:
        self.is_overlay = bool(enabled)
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
                    form.ShowInTaskbar = False
                    form.FormBorderStyle = getattr(WinForms.FormBorderStyle, "None")
                    form.Opacity = max(0.35, min(1.0, float(alpha) / 255.0))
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
                else:
                    hwnd_val = int(form.Handle.ToInt64())
                    hwnd = wintypes.HWND(hwnd_val)
                    cur_ex = user32.GetWindowLongW(hwnd, GWL_EXSTYLE)
                    user32.SetWindowLongW(hwnd, GWL_EXSTYLE, cur_ex & ~WS_EX_TRANSPARENT)
                    form.FormBorderStyle = WinForms.FormBorderStyle.Sizable
                    form.Opacity = 1.0
                    form.ShowInTaskbar = True
                    form.TopMost = bool(self.is_pinned)
                    z_after = HWND_TOPMOST if self.is_pinned else HWND_NOTOPMOST
                    user32.SetWindowPos(
                        wintypes.HWND(int(form.Handle.ToInt64())),
                        wintypes.HWND(z_after),
                        0, 0, 0, 0,
                        SWP_NOMOVE | SWP_NOSIZE | SWP_FRAMECHANGED,
                    )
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
    ):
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
