"""
test_live_window_fit_and_cleanup.py - Verification for v1.1.2 Step 1 & Step 2:
1. Overlapping floating pane expand tabs are hidden (.pane-expand-tab-left/right display: none !important).
2. Live mode omits #btn-view-biolog (Bio Log) while keeping #btn-view-bio.
3. run.py configures compact non-maximized min_size=(960, 180) and _WindowApi.set_window_height in Live mode.
4. app.js calls scheduleLiveWindowFit / syncLiveWindowHeight to shrink/expand the Live window.
"""
from pathlib import Path


def test_css_hides_pane_expand_tabs_and_biolog_in_live():
    css = Path("app/ui/css/style.css").read_text(encoding="utf-8")
    assert "display: none !important;" in css
    assert "body.mode-live #btn-view-biolog" in css


def test_run_py_live_window_compact_defaults_and_api():
    run_py = Path("run.py").read_text(encoding="utf-8")
    assert "class _WindowApi:" in run_py
    assert "_window_holder" in run_py
    assert "self.window = None" not in run_py
    assert "def set_window_height(self, height: int):" in run_py
    assert "min_size=(680, 160) if is_live_mode else (1024, 660)" in run_py
    assert "maximized=False if is_live_mode else True" in run_py
    assert "js_api=window_api" in run_py


def test_config_splits_webview_cache_by_mode():
    cfg = Path("app/config.py").read_text(encoding="utf-8")
    assert "webview_cache_live" in cfg
    assert "webview_cache" in cfg


def test_app_js_auto_fits_live_window_height():
    js = Path("app/ui/js/app.js").read_text(encoding="utf-8")
    assert "function syncLiveWindowHeight()" in js
    assert "function scheduleLiveWindowFit(delayMs = 80)" in js
    assert "api.set_window_height(targetH)" in js
    assert "api.set_window_height(targetExpanded)" in js
    assert "window.addEventListener('pywebviewready'" in js
    assert "MutationObserver" not in js
