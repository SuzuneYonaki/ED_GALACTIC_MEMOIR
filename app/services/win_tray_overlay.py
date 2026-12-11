"""
win_tray_overlay.py - Windows Win32 Always-on-Top, Click-through Overlay,
and System Tray Icon helper (zero external dependencies).
"""
import os
import threading
import time
from pathlib import Path
from typing import Callable, Optional

if os.name == "nt":
    import ctypes
    from ctypes import wintypes

    user32 = ctypes.windll.user32
    shell32 = ctypes.windll.shell32
    kernel32 = ctypes.windll.kernel32

    HWND_TOPMOST = -1
    HWND_NOTOPMOST = -2
    SWP_NOSIZE = 0x0001
    SWP_NOMOVE = 0x0002
    SWP_NOZORDER = 0x0004
    SWP_NOACTIVATE = 0x0010
    SWP_FRAMECHANGED = 0x0020

    GWL_STYLE = -16
    GWL_EXSTYLE = -20
    WS_CAPTION = 0x00C00000
    WS_THICKFRAME = 0x00040000
    WS_EX_LAYERED = 0x00080000
    WS_EX_TRANSPARENT = 0x00000020
    WS_EX_TOOLWINDOW = 0x00000080
    LWA_ALPHA = 0x00000002

    NIM_ADD = 0x00000000
    NIM_MODIFY = 0x00000001
    NIM_DELETE = 0x00000002
    NIF_MESSAGE = 0x00000001
    NIF_ICON = 0x00000002
    NIF_TIP = 0x00000004

    WM_DESTROY = 0x0002
    WM_COMMAND = 0x0111
    WM_USER = 0x0400
    WM_TRAYICON = WM_USER + 20
    WM_LBUTTONUP = 0x0202
    WM_LBUTTONDBLCLK = 0x0203
    WM_RBUTTONUP = 0x0205

    TPM_RETURNCMD = 0x0100
    TPM_RIGHTBUTTON = 0x0002
    MF_STRING = 0x00000000
    MF_SEPARATOR = 0x00000800

    IMAGE_ICON = 1
    LR_LOADFROMFILE = 0x00000010
    LR_DEFAULTSIZE = 0x00000040
    IDI_APPLICATION = 32512

    LRESULT = ctypes.c_ssize_t
    WNDPROC = ctypes.WINFUNCTYPE(LRESULT, wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM)

    class WNDCLASSW(ctypes.Structure):
        _fields_ = [
            ("style", wintypes.UINT),
            ("lpfnWndProc", WNDPROC),
            ("cbClsExtra", ctypes.c_int),
            ("cbWndExtra", ctypes.c_int),
            ("hInstance", wintypes.HINSTANCE),
            ("hIcon", wintypes.HICON),
            ("hCursor", wintypes.HANDLE),
            ("hbrBackground", wintypes.HBRUSH),
            ("lpszMenuName", wintypes.LPCWSTR),
            ("lpszClassName", wintypes.LPCWSTR),
        ]

    class NOTIFYICONDATAW(ctypes.Structure):
        _fields_ = [
            ("cbSize", wintypes.DWORD),
            ("hWnd", wintypes.HWND),
            ("uID", wintypes.UINT),
            ("uFlags", wintypes.UINT),
            ("uCallbackMessage", wintypes.UINT),
            ("hIcon", wintypes.HICON),
            ("szTip", wintypes.WCHAR * 128),
        ]

    user32.DefWindowProcW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
    user32.DefWindowProcW.restype = LRESULT


def find_process_window_hwnd(pid: Optional[int] = None) -> Optional[int]:
    """Finds the primary visible top-level HWND belonging to the given PID."""
    if os.name != "nt":
        return None
    target_pid = pid or os.getpid()
    found = []

    EnumWindowsProc = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

    def _callback(hwnd, _lparam):
        proc_id = wintypes.DWORD()
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(proc_id))
        if proc_id.value == target_pid:
            if user32.GetWindow(hwnd, 4) == 0:  # GW_OWNER == 0 (top-level)
                length = user32.GetWindowTextLengthW(hwnd)
                if length > 0 and user32.IsWindowVisible(hwnd):
                    found.append(hwnd)
                    return False
        return True

    user32.EnumWindows(EnumWindowsProc(_callback), 0)
    return found[0] if found else None


class WindowStyleController:
    """Manages always-on-top pinning and borderless transparent click-through overlay."""

    def __init__(self):
        self._saved_style: Optional[int] = None
        self._saved_ex_style: Optional[int] = None
        self.is_pinned: bool = False
        self.is_overlay: bool = False

    def set_always_on_top(self, enabled: bool) -> bool:
        self.is_pinned = bool(enabled)
        if os.name != "nt":
            return True
        hwnd = find_process_window_hwnd()
        if not hwnd:
            return False
        z_order = HWND_TOPMOST if (self.is_pinned or self.is_overlay) else HWND_NOTOPMOST
        user32.SetWindowPos(hwnd, z_order, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE)
        return True

    def set_overlay_mode(self, enabled: bool, alpha: int = 212) -> bool:
        self.is_overlay = bool(enabled)
        if os.name != "nt":
            return True
        hwnd = find_process_window_hwnd()
        if not hwnd:
            return False

        if self.is_overlay:
            cur_style = user32.GetWindowLongW(hwnd, GWL_STYLE)
            cur_ex = user32.GetWindowLongW(hwnd, GWL_EXSTYLE)
            if self._saved_style is None:
                self._saved_style = cur_style
            if self._saved_ex_style is None:
                self._saved_ex_style = cur_ex

            new_style = cur_style & ~(WS_CAPTION | WS_THICKFRAME)
            new_ex = cur_ex | WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW
            user32.SetWindowLongW(hwnd, GWL_STYLE, new_style)
            user32.SetWindowLongW(hwnd, GWL_EXSTYLE, new_ex)
            user32.SetLayeredWindowAttributes(hwnd, 0, max(90, min(255, int(alpha))), LWA_ALPHA)
            user32.SetWindowPos(
                hwnd,
                HWND_TOPMOST,
                0, 0, 0, 0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_FRAMECHANGED,
            )
        else:
            if self._saved_style is not None:
                user32.SetWindowLongW(hwnd, GWL_STYLE, self._saved_style)
            if self._saved_ex_style is not None:
                user32.SetWindowLongW(hwnd, GWL_EXSTYLE, self._saved_ex_style)
            else:
                cur_ex = user32.GetWindowLongW(hwnd, GWL_EXSTYLE)
                user32.SetWindowLongW(hwnd, GWL_EXSTYLE, cur_ex & ~(WS_EX_TRANSPARENT | WS_EX_LAYERED | WS_EX_TOOLWINDOW))
            z_order = HWND_TOPMOST if self.is_pinned else HWND_NOTOPMOST
            user32.SetWindowPos(
                hwnd,
                z_order,
                0, 0, 0, 0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_FRAMECHANGED,
            )
            self._saved_style = None
            self._saved_ex_style = None
        return True


class WinTrayIcon:
    """Lightweight Win32 System Tray Icon running on a dedicated message-pump thread."""

    CMD_RESTORE = 1001
    CMD_EXIT_OVERLAY = 1002
    CMD_QUIT = 1003

    def __init__(
        self,
        tooltip: str = "ED GALACTIC MEMOIR LIVE",
        icon_path: Optional[Path] = None,
        on_restore: Optional[Callable[[], None]] = None,
        on_exit_overlay: Optional[Callable[[], None]] = None,
        on_quit: Optional[Callable[[], None]] = None,
    ):
        self.tooltip = tooltip[:120]
        self.icon_path = icon_path
        self.on_restore = on_restore
        self.on_exit_overlay = on_exit_overlay
        self.on_quit = on_quit
        self._thread: Optional[threading.Thread] = None
        self._hwnd = None
        self._nid = None
        self._running = False
        self._wndproc_ref = None
        self._ready_event = threading.Event()

    def ensure_started(self):
        if os.name != "nt" or self._running:
            return
        self._running = True
        self._ready_event.clear()
        self._thread = threading.Thread(target=self._run_loop, daemon=True)
        self._thread.start()
        self._ready_event.wait(timeout=2.0)

    def stop(self):
        if os.name != "nt" or not self._running:
            return
        self._running = False
        if self._hwnd:
            try:
                user32.PostMessageW(self._hwnd, WM_DESTROY, 0, 0)
            except Exception:
                pass

    def _load_hicon(self):
        if self.icon_path and Path(self.icon_path).exists():
            hicon = user32.LoadImageW(
                None,
                str(self.icon_path),
                IMAGE_ICON,
                0,
                0,
                LR_LOADFROMFILE | LR_DEFAULTSIZE,
            )
            if hicon:
                return hicon
        return user32.LoadIconW(None, IDI_APPLICATION)

    def _show_context_menu(self, hwnd):
        hmenu = user32.CreatePopupMenu()
        user32.AppendMenuW(hmenu, MF_STRING, self.CMD_RESTORE, "LIVE ウィンドウを表示 / 復帰")
        user32.AppendMenuW(hmenu, MF_STRING, self.CMD_EXIT_OVERLAY, "オーバーレイ解除 (通常操作へ)")
        user32.AppendMenuW(hmenu, MF_SEPARATOR, 0, None)
        user32.AppendMenuW(hmenu, MF_STRING, self.CMD_QUIT, "終了 (Exit)")

        pt = wintypes.POINT()
        user32.GetCursorPos(ctypes.byref(pt))
        user32.SetForegroundWindow(hwnd)
        cmd = user32.TrackPopupMenu(
            hmenu,
            TPM_RETURNCMD | TPM_RIGHTBUTTON,
            pt.x,
            pt.y,
            0,
            hwnd,
            None,
        )
        user32.DestroyMenu(hmenu)

        if cmd == self.CMD_RESTORE and self.on_restore:
            threading.Thread(target=self.on_restore, daemon=True).start()
        elif cmd == self.CMD_EXIT_OVERLAY and self.on_exit_overlay:
            threading.Thread(target=self.on_exit_overlay, daemon=True).start()
        elif cmd == self.CMD_QUIT and self.on_quit:
            threading.Thread(target=self.on_quit, daemon=True).start()

    def _run_loop(self):
        hinst = kernel32.GetModuleHandleW(None)
        class_name = f"EdMemoirTray_{os.getpid()}_{int(time.time() * 1000)}"

        def _wnd_proc(hwnd, msg, wparam, lparam):
            if msg == WM_TRAYICON:
                if lparam in (WM_LBUTTONUP, WM_LBUTTONDBLCLK):
                    if self.on_restore:
                        threading.Thread(target=self.on_restore, daemon=True).start()
                elif lparam == WM_RBUTTONUP:
                    self._show_context_menu(hwnd)
                return 0
            if msg == WM_DESTROY:
                if self._nid is not None:
                    shell32.Shell_NotifyIconW(NIM_DELETE, ctypes.byref(self._nid))
                    self._nid = None
                user32.PostQuitMessage(0)
                return 0
            return user32.DefWindowProcW(hwnd, msg, wparam, lparam)

        self._wndproc_ref = WNDPROC(_wnd_proc)
        wc = WNDCLASSW()
        wc.lpfnWndProc = self._wndproc_ref
        wc.hInstance = hinst
        wc.lpszClassName = class_name

        if not user32.RegisterClassW(ctypes.byref(wc)):
            self._ready_event.set()
            return

        hwnd = user32.CreateWindowExW(0, class_name, class_name, 0, 0, 0, 0, 0, None, None, hinst, None)
        self._hwnd = hwnd
        if not hwnd:
            self._ready_event.set()
            return

        nid = NOTIFYICONDATAW()
        nid.cbSize = ctypes.sizeof(NOTIFYICONDATAW)
        nid.hWnd = hwnd
        nid.uID = 1
        nid.uFlags = NIF_MESSAGE | NIF_ICON | NIF_TIP
        nid.uCallbackMessage = WM_TRAYICON
        nid.hIcon = self._load_hicon()
        nid.szTip = self.tooltip
        self._nid = nid
        shell32.Shell_NotifyIconW(NIM_ADD, ctypes.byref(nid))
        self._ready_event.set()

        msg = wintypes.MSG()
        while self._running and user32.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
            user32.TranslateMessage(ctypes.byref(msg))
            user32.DispatchMessageW(ctypes.byref(msg))

        if self._nid is not None:
            shell32.Shell_NotifyIconW(NIM_DELETE, ctypes.byref(self._nid))
            self._nid = None
        self._hwnd = None
