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
    user32 = ctypes.windll.user32
    GWL_EXSTYLE = -20
    WS_EX_TRANSPARENT = 0x00000020
    WS_EX_TOOLWINDOW = 0x00000080
    SWP_NOSIZE = 0x0001
    SWP_NOMOVE = 0x0002
    SWP_NOZORDER = 0x0004
    SWP_NOACTIVATE = 0x0010
    SWP_FRAMECHANGED = 0x0020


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

    def __init__(self):
        self._win = None
        self.is_pinned: bool = False
        self.is_overlay: bool = False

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
            form.TopMost = bool(self.is_pinned or self.is_overlay)

        _run_on_ui_thread(self._win, _apply)
        return True

    def set_overlay_mode(self, enabled: bool, alpha: int = 205) -> bool:
        self.is_overlay = bool(enabled)
        if os.name != "nt" or self._win is None:
            return True

        def _apply():
            import clr
            clr.AddReference("System.Windows.Forms")
            import System.Windows.Forms as WinForms

            form = getattr(self._win, "native", None)
            if form is None:
                return
            hwnd = int(form.Handle.ToInt64())

            if self.is_overlay:
                form.FormBorderStyle = getattr(WinForms.FormBorderStyle, "None")
                form.Opacity = max(0.35, min(1.0, float(alpha) / 255.0))
                form.TopMost = True
                cur_ex = user32.GetWindowLongW(hwnd, GWL_EXSTYLE)
                user32.SetWindowLongW(hwnd, GWL_EXSTYLE, cur_ex | WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW)
                user32.SetWindowPos(hwnd, 0, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED)
            else:
                cur_ex = user32.GetWindowLongW(hwnd, GWL_EXSTYLE)
                user32.SetWindowLongW(hwnd, GWL_EXSTYLE, cur_ex & ~(WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW))
                form.FormBorderStyle = WinForms.FormBorderStyle.Sizable
                form.Opacity = 1.0
                form.TopMost = bool(self.is_pinned)
                user32.SetWindowPos(hwnd, 0, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_FRAMECHANGED)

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
    ):
        self.tooltip = tooltip[:63]
        self.icon_path = icon_path
        self.on_restore = on_restore
        self.on_exit_overlay = on_exit_overlay
        self.on_quit = on_quit
        self._win = None
        self._notify_icon = None
        self._menu = None
        self._started = False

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
            except Exception as exc:
                self._last_error = repr(exc)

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
