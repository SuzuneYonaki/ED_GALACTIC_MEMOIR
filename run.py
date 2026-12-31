import sys
import os
import io
import time
import threading
import socket
import urllib.request
import psutil
import uvicorn
import webview

# Safe standard output for GUI (noconsole) mode
if sys.stdout is None:
    sys.stdout = io.StringIO()
if sys.stderr is None:
    sys.stderr = io.StringIO()

from app.config import HOST, PORT, APP_MODE, BASE_DIR, DATA_DIR, RESOURCE_DIR, WEBVIEW_CACHE_DIR, APP_VERSION
from app.db.database import checkpoint_wal, init_db
from app.server.api import app

def log_msg(msg: str):
    """Outputs to stdout and app/data/run.log for diagnostics."""
    try:
        ts = time.strftime("%Y-%m-%d %H:%M:%S")
        line = f"[{ts}] {msg}\n"
        if sys.stdout:
            sys.stdout.write(line)
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        with open(DATA_DIR / "run.log", "a", encoding="utf-8") as f:
            f.write(line)
    except Exception:
        pass

def get_own_process_family():
    """Returns set of PIDs in current process hierarchy (ancestors and descendants)."""
    pids = set()
    try:
        cur = psutil.Process()
        pids.add(cur.pid)
        # Ancestors
        p = cur.parent()
        while p:
            pids.add(p.pid)
            try:
                p = p.parent()
            except Exception:
                break
        # Children
        for c in cur.children(recursive=True):
            pids.add(c.pid)
    except Exception:
        pids.add(os.getpid())
    return pids

def cleanup_stale_instances():
    """Terminates any orphan background processes of ED_GALACTIC_MEMOIR.exe and associated msedgewebview2 from previous runs."""
    family = get_own_process_family()
    for proc in psutil.process_iter(['pid', 'name', 'cmdline']):
        try:
            pid = proc.info['pid']
            if pid not in family:
                pname = (proc.info['name'] or '').lower()
                cmdline = proc.info.get('cmdline') or []
                cmdline_str = " ".join(cmdline).lower()
                
                is_stale_app = pname == 'ed_journal_analyzer.exe'
                is_stale_webview = (pname == 'msedgewebview2.exe' and 'ed_journal_analyzer.exe' in cmdline_str)
                
                if is_stale_app or is_stale_webview:
                    log_msg(f"[Cleanup] Terminating stale instance PID {pid} ({pname})")
                    proc.terminate()
                    try:
                        proc.wait(timeout=1.5)
                    except Exception:
                        proc.kill()
        except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.TimeoutExpired):
            pass

def free_port_if_stale(port=8686):
    """Frees the specified port if it is held by an orphan ED_Journal_Analyzer process."""
    family = get_own_process_family()
    try:
        for conn in psutil.net_connections(kind='inet'):
            if conn.laddr and conn.laddr.port == port and conn.status == 'LISTEN':
                if conn.pid and conn.pid not in family:
                    try:
                        proc = psutil.Process(conn.pid)
                        pname = proc.name().lower()
                        if 'ed_journal_analyzer' in pname:
                            log_msg(f"[Port] Freeing port {port} held by stale process (PID {conn.pid})")
                            proc.terminate()
                            try:
                                proc.wait(timeout=1.5)
                            except Exception:
                                proc.kill()
                    except Exception:
                        pass
    except Exception:
        pass

class ResilientServerRunner:
    """Runs FastAPI via uvicorn with automatic port migration on conflict (8686 -> 8687...)."""
    def __init__(self, host="127.0.0.1", start_port=8686, max_tries=30):
        self.host = host
        self.start_port = start_port
        self.max_tries = max_tries
        self.active_port = None
        self.server = None
        self.ready_event = threading.Event()
        self.error = None

    def start_in_background(self):
        t = threading.Thread(target=self._run_loop, daemon=True)
        t.start()
        return t

    def _run_loop(self):
        for port in range(self.start_port, self.start_port + self.max_tries):
            # 1. Quick check: Is another server already listening?
            with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
                try:
                    s.settimeout(0.15)
                    s.connect((self.host, port))
                    # Already listening: port is occupied
                    log_msg(f"[Server] Port {port} is already listening, trying next port...")
                    continue
                except (ConnectionRefusedError, OSError, socket.timeout):
                    pass

            # 2. Test bind with exclusive addr use
            try:
                test_sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
                if hasattr(socket, 'SO_EXCLUSIVEADDRUSE'):
                    test_sock.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
                else:
                    test_sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
                test_sock.bind((self.host, port))
                test_sock.close()
            except OSError as e:
                log_msg(f"[Server] Port {port} cannot be bound ({e}), trying next port...")
                continue

            # 3. Start uvicorn on this port
            try:
                config = uvicorn.Config(
                    app,
                    host=self.host,
                    port=port,
                    log_level="error",
                    access_log=False
                )
                self.server = uvicorn.Server(config)
                self.active_port = port
                self.ready_event.set()
                log_msg(f"[Server] Running on http://{self.host}:{port}")
                self.server.run()
                break
            except OSError as e:
                log_msg(f"[Server] Uvicorn failed to bind on port {port}: {e}")
                self.ready_event.clear()
                self.active_port = None
                continue
            except Exception as e:
                log_msg(f"[Server] Unexpected startup error: {e}")
                self.error = e
                break

def wait_for_server(url, timeout=12.0):
    start = time.time()
    while time.time() - start < timeout:
        try:
            with urllib.request.urlopen(f"{url}/api/scan_status", timeout=1.0) as resp:
                if resp.status == 200:
                    return True
        except Exception:
            time.sleep(0.15)
    return False

def setup_webview_capture_flags(stream_mode=False):
    """Configures Chromium/WebView2 flags for OBS Studio and Window Capture compatibility.

    - ElasticOverscroll,CalculateNativeWinOcclusion & disable-backgrounding-occluded-windows:
      Combined into a single --disable-features flag so Chromium does not overwrite one with another.
    - disable-gpu & disable-gpu-compositing:
      Optional stream compatibility mode for multi-GPU setups or BitBlt capture mode
      to prevent black screen issues.
    """
    flags = [
        "--disable-features=ElasticOverscroll,CalculateNativeWinOcclusion",
        "--disable-backgrounding-occluded-windows",
    ]
    if stream_mode:
        flags.extend([
            "--disable-gpu",
            "--disable-gpu-compositing",
            "--disable-gpu-sandbox",
        ])

    # Arguments the user set are kept. A restarted app inherits what we wrote last
    # time, so start again from the user's own value (stream mode may be off now).
    user_args = os.environ.get("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", "")
    if user_args and user_args == os.environ.get("ED_WEBVIEW2_APPLIED_ARGS"):
        user_args = os.environ.get("ED_WEBVIEW2_USER_ARGS", "")
    os.environ["ED_WEBVIEW2_USER_ARGS"] = user_args

    # Chromium honors only one --disable-features, so both feature lists are merged
    features, others = [], []
    for tok in user_args.split() + flags:
        if tok.startswith("--disable-features="):
            features += [f for f in tok.split("=", 1)[1].split(",") if f and f not in features]
        elif tok not in others:
            others.append(tok)
    flags = ["--disable-features=" + ",".join(features)] + others

    new_args_str = " ".join(flags)
    os.environ["WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"] = new_args_str
    os.environ["ED_WEBVIEW2_APPLIED_ARGS"] = new_args_str
    log_msg(f"[WebView2 Capture Flags] {new_args_str}")

    if os.name == "nt":
        try:
            import webview.platforms.edgechromium as ec
            orig_webview2 = ec.WebView2
            if not getattr(orig_webview2, "_gm_capture_patched", False):
                class _CaptureWebView2(orig_webview2):
                    _gm_capture_patched = True

                    def EnsureCoreWebView2Async(self, env=None):
                        try:
                            props = getattr(self, "CreationProperties", None)
                            if props is not None:
                                existing = str(getattr(props, "AdditionalBrowserArguments", "") or "")
                                extra_parts = []
                                for tok in existing.split():
                                    if tok.startswith("--disable-features="):
                                        continue
                                    if tok not in flags:
                                        extra_parts.append(tok)
                                merged = " ".join(flags + extra_parts).strip()
                                props.AdditionalBrowserArguments = merged
                                log_msg(f"[WebView2 CreationProperties] {merged}")
                        except Exception as exc:
                            log_msg(f"[WebView2 CreationProperties Error] {exc!r}")
                        return super().EnsureCoreWebView2Async(env)

                ec.WebView2 = _CaptureWebView2
        except Exception as exc:
            log_msg(f"[WebView2 Patch Warning] {exc!r}")

def main():
    log_msg(f"=== Starting ED Journal Analyzer (PID {os.getpid()}) ===")
    
    # Check if stream capture compatibility mode is enabled via CLI flags or module_settings.json
    cli_stream_mode = "--stream-mode" in sys.argv or "--disable-gpu" in sys.argv
    saved_stream_mode = False
    try:
        settings_file = DATA_DIR / "module_settings.json"
        if settings_file.exists():
            import json
            with open(settings_file, "r", encoding="utf-8") as f:
                saved_stream_mode = bool(json.load(f).get("stream_capture_mode", False))
    except Exception:
        pass
    setup_webview_capture_flags(stream_mode=(cli_stream_mode or saved_stream_mode))
    
    # 0. Ensure database tables and schema migrations are applied
    try:
        init_db()
        log_msg("[Startup] Database schema verified and initialized.")
    except Exception as e:
        log_msg(f"[Startup Error] Failed to initialize DB: {e}")

    # 1. Startup safety: Terminate stale instances
    cleanup_stale_instances()
    free_port_if_stale(PORT)

    # 2. Start server with automatic port migration
    runner = ResilientServerRunner(host=HOST, start_port=PORT, max_tries=30)
    runner.start_in_background()

    # Wait for runner to find a port and start
    if not runner.ready_event.wait(timeout=10.0) or runner.active_port is None:
        log_msg("[Error] Failed to initialize server port.")
        url = None
    else:
        url = f"http://{HOST}:{runner.active_port}"

    # 5. Wait until server is fully responsive via HTTP
    is_ready = False
    if url:
        is_ready = wait_for_server(url, timeout=12.0)

    use_browser = "--browser" in sys.argv

    if use_browser:
        if is_ready:
            import webbrowser
            log_msg(f"Opening in browser: {url}")
            webbrowser.open(url)
            try:
                while True:
                    time.sleep(1)
            except KeyboardInterrupt:
                pass
        checkpoint_wal()
        os._exit(0)
    else:
        # Create Desktop Window with pywebview using dedicated cache directory
        # Keep window reference outside _WindowApi so pywebview never reflects
        # window.native (WinForms/WebView2 COM) into JS.
        from app.services.win_tray_overlay import (
            WindowStyleController, WinTrayIcon, set_window_bounds,
            current_monitor_id, watch_window_drag,
        )
        from app.services import window_placement
        from app.services.overlay_adjust import OverlayAdjust, WinFormsAdjustView
        from app.server.api import WINDOW_CONTROL_HOOKS

        _window_holder = {"window": None}
        _style_ctrl = WindowStyleController(log_fn=log_msg)
        _win_prefs_file = DATA_DIR / "window_prefs.json"
        _win_state = {"close_behavior": "exit", "force_quit": False, "resize_seq": 0}

        def _load_win_prefs():
            try:
                if _win_prefs_file.exists():
                    import json as _json
                    data = _json.loads(_win_prefs_file.read_text(encoding="utf-8"))
                    if data.get("close_behavior") in ("exit", "tray"):
                        _win_state["close_behavior"] = data["close_behavior"]
            except Exception:
                pass

        def _save_win_prefs(patch: dict):
            try:
                import json as _json
                cur = {}
                if _win_prefs_file.exists():
                    cur = _json.loads(_win_prefs_file.read_text(encoding="utf-8"))
                cur.update(patch)
                _win_prefs_file.write_text(_json.dumps(cur, ensure_ascii=False, indent=2), encoding="utf-8")
            except Exception:
                pass

        _load_win_prefs()
        _win_state["placement"] = window_placement.load_placement(_win_prefs_file, APP_MODE)
        _style_ctrl.set_overlay_opacity(window_placement.load_opacity(_win_prefs_file, APP_MODE))
        _tray_holder = {"tray": None}

        def _save_placement():
            try:
                window_placement.save_placement(_win_prefs_file, APP_MODE, _win_state["placement"])
            except Exception as exc:
                log_msg(f"[WindowPlacement Error] {exc!r}")

        def _apply_placement(restore: bool = False):
            if APP_MODE != "live" or not _win_state["placement"]["enabled"]:
                return
            try:
                set_window_bounds(_window_holder.get("window"),
                                  placement=_win_state["placement"], restore=restore)
            except Exception as exc:
                log_msg(f"[WindowPlacement Error] {exc!r}")

        def _on_overlay_changed():
            _adjust.refresh()
            if _style_ctrl.is_overlay:
                # The overlay re-asserts topmost shortly after it is applied
                threading.Timer(0.3, _adjust.raise_window).start()

        _style_ctrl.on_overlay_applied = _apply_placement
        # The position may have been changed from the adjustment window meanwhile
        _style_ctrl.on_overlay_restored = _apply_placement
        _style_ctrl.on_overlay_changed = _on_overlay_changed

        def _push_placement_to_ui():
            win = _window_holder.get("window")
            if win is None:
                return
            import json as _json
            try:
                win.evaluate_js(
                    "if (typeof window.setWindowPlacementUI === 'function') "
                    f"window.setWindowPlacementUI({_json.dumps(_win_state['placement'])});"
                )
            except Exception:
                pass

        def _on_drag_end(monitors, start, end, insets):
            # The overlay is click-through, so it cannot be dragged
            if _style_ctrl.is_overlay:
                return
            if start.h != end.h:
                _style_ctrl.note_expanded()
            result = window_placement.drag_end(_win_state["placement"], monitors, start, end, insets)
            if result is None:
                return
            updated, rect = result
            if updated is not None:
                _win_state["placement"] = updated
                _save_placement()
                # evaluate_js waits for the UI thread, which is the one running this
                threading.Thread(target=_push_placement_to_ui, daemon=True).start()
            if rect is not None:
                set_window_bounds(_window_holder.get("window"), x=rect.x, y=rect.y)

        def _leave_overlay():
            """Ends the overlay without bringing the main window to the front."""
            win = _window_holder.get("window")
            if _style_ctrl.is_overlay:
                _style_ctrl.set_overlay_mode(False)
                if win is not None:
                    try:
                        win.evaluate_js("if (typeof window.setLiveOverlayUI === 'function') window.setLiveOverlayUI(false);")
                    except Exception:
                        pass

        def _restore_from_tray():
            win = _window_holder.get("window")
            _leave_overlay()
            if win is not None:
                try:
                    win.show()
                    from app.services.win_tray_overlay import _run_on_ui_thread
                    def _activate():
                        form = getattr(win, "native", None)
                        if form is not None:
                            try:
                                import clr
                                clr.AddReference("System.Windows.Forms")
                                import System.Windows.Forms as WinForms
                                if form.WindowState == WinForms.FormWindowState.Minimized:
                                    form.WindowState = WinForms.FormWindowState.Normal
                                form.Show()
                                form.Activate()
                            except Exception:
                                pass
                    _run_on_ui_thread(win, _activate)
                except Exception:
                    pass

        def _exit_overlay_only():
            _restore_from_tray()

        def _quit_from_tray():
            _win_state["force_quit"] = True
            tray = _tray_holder.get("tray")
            if tray is not None:
                tray.stop()
            win = _window_holder.get("window")
            if win is not None:
                try:
                    win.destroy()
                except Exception:
                    pass
            try:
                checkpoint_wal()
            except Exception:
                pass
            os._exit(0)

        def _ensure_live_tray():
            if APP_MODE != "live":
                return None
            tray = _tray_holder.get("tray")
            if tray is None:
                ico_path = RESOURCE_DIR / "app" / "icon.ico"
                tray = WinTrayIcon(
                    tooltip=f"ED GALACTIC MEMOIR LIVE (v{APP_VERSION})",
                    icon_path=ico_path if ico_path.exists() else None,
                    on_restore=_restore_from_tray,
                    on_exit_overlay=_exit_overlay_only,
                    on_quit=_quit_from_tray,
                    log_fn=log_msg,
                    on_toggle_adjust=_adjust.toggle,
                    adjust_label=_adjust.tray_label,
                )
                _tray_holder["tray"] = tray
            tray.attach_window(_window_holder.get("window"))
            tray.ensure_started()
            return tray

        class _WindowApi:
            def set_window_height(self, height: int):
                try:
                    target_h = max(160, int(height))
                except (TypeError, ValueError):
                    return {"ok": False}

                self._resize_later(height=target_h)
                return {"ok": True, "height": target_h}

            def set_client_height(self, height: int, dpr: float = 1.0):
                """Fit the window so its client area is `height` CSS pixels tall."""
                try:
                    client_h = max(40, int(height))
                    ratio = float(dpr)
                except (TypeError, ValueError):
                    return {"ok": False}
                if not 0.5 <= ratio <= 8:
                    ratio = 1.0
                self._resize_later(client_height=client_h, dpr=ratio)
                return {"ok": True, "height": client_h}

            def _resize_later(self, **bounds):
                _win_state["resize_seq"] += 1
                seq = _win_state["resize_seq"]

                def _resize_async():
                    time.sleep(0.04)
                    if seq != _win_state["resize_seq"]:
                        return  # a newer request replaces this one
                    try:
                        if _style_ctrl.is_overlay:
                            # Only content fits apply to the overlay, within its limit
                            if "client_height" not in bounds:
                                return
                            bounds["max_height"] = _style_ctrl.max_height
                        elif "client_height" in bounds:
                            bounds["on_resize"] = _style_ctrl.note_fit
                        else:
                            _style_ctrl.note_expanded()
                        set_window_bounds(_window_holder.get("window"),
                                          placement=_win_state["placement"], **bounds)
                    except Exception as exc:
                        log_msg(f"[WindowBounds Error] {exc!r}")

                threading.Thread(target=_resize_async, daemon=True).start()

            def set_always_on_top(self, enabled: bool):
                flag = bool(enabled)
                def _do():
                    time.sleep(0.03)
                    _style_ctrl.set_always_on_top(flag)
                threading.Thread(target=_do, daemon=True).start()
                return {"ok": True, "pinned": flag}

            def set_overlay_mode(self, enabled: bool, alpha: int = 212):
                if APP_MODE != "live":
                    return {"ok": False, "error": "Overlay mode is only available in LIVE mode"}
                flag = bool(enabled)
                def _do():
                    time.sleep(0.03)
                    try:
                        if flag:
                            _ensure_live_tray()
                        # The saved opacity applies; the alpha callers send is not used
                        _style_ctrl.set_overlay_mode(flag)
                    except Exception as exc:
                        log_msg(f"[OverlayThread Error] {exc!r}")
                threading.Thread(target=_do, daemon=True).start()
                return {"ok": True, "overlay": flag}

            def set_close_behavior(self, behavior: str):
                val = "tray" if str(behavior).strip().lower() == "tray" else "exit"
                _win_state["close_behavior"] = val
                _save_win_prefs({"close_behavior": val})
                return {"ok": True, "close_behavior": val}

            def get_window_prefs(self):
                return {
                    "close_behavior": _win_state["close_behavior"],
                    "pinned": _style_ctrl.is_pinned,
                    "overlay": _style_ctrl.is_overlay,
                    "placement": dict(_win_state["placement"]),
                    "overlay_opacity": int(round(_style_ctrl.overlay_opacity * 100)),
                }

            def set_overlay_opacity(self, percent):
                if APP_MODE != "live":
                    return {"ok": False}
                value = window_placement.clamp_opacity(percent)
                _style_ctrl.set_overlay_opacity(value)
                try:
                    window_placement.save_opacity(_win_prefs_file, APP_MODE, value)
                except Exception as exc:
                    log_msg(f"[WindowPrefs Error] {exc!r}")
                _adjust.refresh()
                return {"ok": True, "opacity": value}

            def set_adjust_labels(self, labels: dict):
                _adjust.set_labels(labels)
                return {"ok": True}

            def set_window_placement(self, patch: dict):
                if APP_MODE != "live" or not isinstance(patch, dict):
                    return {"ok": False}
                updated = window_placement.apply_patch(_win_state["placement"], patch)
                # The snap step only matters at the end of a drag: it never moves the window
                moves = any(key != "snap" for key in patch)
                if moves:
                    monitor = current_monitor_id(_window_holder.get("window"))
                    updated["monitor"] = monitor or updated["monitor"]
                _win_state["placement"] = updated
                _save_placement()
                if moves:
                    _apply_placement()
                _adjust.refresh()
                return {"ok": True, "placement": dict(updated)}

            def apply_window_placement(self):
                """The "move there now" button: also brings back a maximized window."""
                if APP_MODE != "live":
                    return {"ok": False}
                monitor = current_monitor_id(_window_holder.get("window"))
                if monitor:
                    _win_state["placement"]["monitor"] = monitor
                    _save_placement()
                _apply_placement(restore=True)
                return {"ok": True}

            def resize_window(self, width: int, height: int):
                win = _window_holder.get("window")
                w = max(500, int(width))
                h = max(160, int(height))
                _style_ctrl.note_expanded()
                try:
                    set_window_bounds(win, width=w, height=h, restore=True,
                                      placement=_win_state["placement"])
                except Exception as exc:
                    log_msg(f"[WindowBounds Error] {exc!r}")
                return {"ok": True, "width": w, "height": h}

        window_api = _WindowApi()

        def _run_ui(fn):
            from app.services.win_tray_overlay import _run_on_ui_thread
            _run_on_ui_thread(_window_holder.get("window"), fn)

        def _push_to_ui(script: str):
            # evaluate_js waits for the UI thread, which the adjustment window runs on
            def _push():
                try:
                    _window_holder["window"].evaluate_js(script)
                except Exception:
                    pass

            threading.Thread(target=_push, daemon=True).start()

        def _adjust_opacity(value):
            res = window_api.set_overlay_opacity(value)
            if res.get("ok"):
                _push_to_ui("if (typeof window.setOverlayOpacityUI === 'function') "
                            f"window.setOverlayOpacityUI({int(res['opacity'])});")

        def _adjust_placement(patch: dict):
            if window_api.set_window_placement(patch).get("ok"):
                threading.Thread(target=_push_placement_to_ui, daemon=True).start()

        _adjust = OverlayAdjust(
            run_ui=_run_ui,
            view_factory=lambda panel: WinFormsAdjustView(
                panel, getattr(_window_holder.get("window"), "native", None)),
            get_state=lambda: {
                "opacity": int(round(_style_ctrl.overlay_opacity * 100)),
                "placement": dict(_win_state["placement"]),
                "overlay": _style_ctrl.is_overlay,
            },
            set_opacity=_adjust_opacity,
            set_placement=_adjust_placement,
            exit_overlay=lambda: threading.Thread(target=_leave_overlay, daemon=True).start(),
            log_fn=log_msg,
        )
        WINDOW_CONTROL_HOOKS["set_pin"] = window_api.set_always_on_top
        WINDOW_CONTROL_HOOKS["set_overlay"] = window_api.set_overlay_mode
        WINDOW_CONTROL_HOOKS["set_overlay_opacity"] = window_api.set_overlay_opacity
        WINDOW_CONTROL_HOOKS["set_close_behavior"] = window_api.set_close_behavior
        WINDOW_CONTROL_HOOKS["get_prefs"] = window_api.get_window_prefs
        WINDOW_CONTROL_HOOKS["resize_window"] = window_api.resize_window
        WINDOW_CONTROL_HOOKS["set_placement"] = window_api.set_window_placement
        WINDOW_CONTROL_HOOKS["apply_placement"] = window_api.apply_window_placement
        if is_ready:
            is_live_mode = (APP_MODE == "live")
            win_title = (
                f"ED GALACTIC MEMOIR LIVE (v{APP_VERSION})"
                if is_live_mode
                else f"ED GALACTIC MEMOIR 旅のしおり (v{APP_VERSION}) - Your Flight Log, Your Legacy."
            )
            window = webview.create_window(
                title=win_title,
                url=url,
                width=1024 if is_live_mode else 1380,
                height=640 if is_live_mode else 840,
                min_size=(500, 180) if is_live_mode else (1024, 660),
                maximized=False if is_live_mode else True,
                js_api=window_api,
                background_color="#0a0c10"
            )
            _window_holder["window"] = window
            _style_ctrl.attach_window(window)
            if is_live_mode:
                window.events.shown += lambda: watch_window_drag(window, _on_drag_end)
        else:
            # Fallback error screen if server failed to start
            error_html = """
            <!DOCTYPE html>
            <html style="background: #0a0c10; color: #f1f5f9; font-family: sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh;">
            <body style="text-align: center; max-width: 600px; padding: 20px;">
                <h1 style="color: #ef4444; font-size: 1.5rem;">⚠️ ローカルサーバーの起動に失敗しました</h1>
                <p style="color: #94a3b8; line-height: 1.6; margin-top: 12px;">
                    ポートの競合または前回のプロセスが残存している可能性があります。<br>
                    タスクマネージャーから「ED_GALACTIC_MEMOIR.exe」を終了してから再度起動してください。
                </p>
                <div style="margin-top: 24px;">
                    <button onclick="window.close()" style="background: #ff7100; color: #000; font-weight: bold; border: none; padding: 10px 24px; border-radius: 4px; cursor: pointer;">
                        閉じる
                    </button>
                </div>
            </body>
            </html>
            """
            window = webview.create_window(
                title="ED GALACTIC MEMOIR - Startup Error",
                html=error_html,
                width=700,
                height=450,
                background_color="#0a0c10"
            )

        def on_window_closing():
            if APP_MODE == "live" and _win_state["close_behavior"] == "tray" and not _win_state["force_quit"]:
                try:
                    _ensure_live_tray()
                    window.hide()
                except Exception:
                    pass
                return False  # False cancels closing in pywebview Event.set()
            return True

        def on_window_closed():
            tray = _tray_holder.get("tray")
            if tray is not None:
                tray.stop()
            log_msg("[Shutdown] Window closed. Checkpointing SQLite WAL...")
            try:
                checkpoint_wal()
            except Exception:
                pass
            log_msg("[Shutdown] Complete. Exiting process.")
            os._exit(0)

        window.events.closing += on_window_closing
        window.events.closed += on_window_closed
        try:
            webview.start(debug=False, private_mode=False, storage_path=str(WEBVIEW_CACHE_DIR))
        finally:
            try:
                checkpoint_wal()
            except Exception:
                pass
            os._exit(0)

if __name__ == "__main__":
    main()

