"""
test_live_view_toggle_and_panes.py - Regression tests for Step 2:
1. Live mode omits #btn-view-sysmap and defaults to closed bottom view & collapsed side panes.
2. Push-on / push-off toggle behavior for center-pane views in both modes.
"""
from pathlib import Path


def test_css_omits_sysmap_in_live_and_has_closed_view_class():
    css = Path("app/ui/css/style.css").read_text(encoding="utf-8")
    assert "body.mode-live #btn-view-sysmap" in css
    assert ".map-content-area.is-view-closed" in css


def test_app_js_implements_push_on_off_view_toggle_and_live_defaults():
    js = Path("app/ui/js/app.js").read_text(encoding="utf-8")
    assert "function switchCenterPaneView(viewName, options = {})" in js
    assert "else if (!options.forceOpen && state.currentView === viewName)" in js
    assert "container.classList.add('is-view-closed')" in js
    assert "if (state.appMode === 'live' && viewName === 'sysmap')" in js
    assert "window.setSidePanesCollapsed(true, true);" in js
    assert "if (state.appMode !== 'live') {\n      switchCenterPaneView('sysmap', { forceOpen: true });\n    }" in js
