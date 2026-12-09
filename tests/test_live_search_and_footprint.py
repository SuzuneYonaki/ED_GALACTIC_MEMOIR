"""
test_live_search_and_footprint.py - Verification for Step 5:
1. style.css keeps #group-search-controls visible in Live mode.
2. app.js forwards state.filters.q into fetchParams when in Live mode.
3. left_pane.html retains #system-search and #external-check-row inside #group-search-controls.
"""
from pathlib import Path


def test_live_mode_keeps_search_group_and_external_check():
    css = Path("app/ui/css/style.css").read_text(encoding="utf-8")
    assert "body.mode-live #left-controls-col .collapsible-group:not(#group-search-controls)" in css

    html = Path("app/ui/components/left_pane.html").read_text(encoding="utf-8")
    assert 'id="group-search-controls"' in html
    assert 'id="system-search"' in html
    assert 'id="external-check-row"' in html
    assert 'id="cb-external-footprint"' in html


def test_app_js_passes_search_query_in_live_mode():
    js = Path("app/ui/js/app.js").read_text(encoding="utf-8")
    assert "if (state.appMode === 'live' && state.filters && state.filters.q)" in js
    assert "fetchParams.set('q', state.filters.q);" in js
