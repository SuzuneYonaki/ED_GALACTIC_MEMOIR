"""
test_live_header_slim_v114.py - Verification for v1.1.4 Live mode header slimming:
1. Live mode hides #header-logged-group, #btn-toggle-layout, #share-dropdown-container,
   #current-system-mass-badge, #btn-sync-edsm, #btn-sync-spansh, #btn-sync-traffic.
2. Live mode keeps left search bar always visible when left pane is open.
3. Region badge and distances container share .system-header-meta-row.
"""
from pathlib import Path


def test_css_hides_live_header_clutter_and_keeps_search_visible():
    css = Path("app/ui/css/style.css").read_text(encoding="utf-8")
    for sel in (
        "body.mode-live #header-logged-group",
        "body.mode-live #btn-toggle-layout",
        "body.mode-live #share-dropdown-container",
        "body.mode-live #current-system-mass-badge",
        "body.mode-live #btn-sync-edsm",
        "body.mode-live #btn-sync-spansh",
        "body.mode-live #btn-sync-traffic",
        "body.mode-live #group-search-controls .collapsible-body",
    ):
        assert sel in css


def test_center_pane_aligns_region_and_distances_in_meta_row():
    html = Path("app/ui/components/center_pane.html").read_text(encoding="utf-8")
    meta_start = html.index('class="system-header-meta-row"')
    meta_end = html.index('<div class="system-total-payout"')
    meta_block = html[meta_start:meta_end]
    assert 'id="current-system-region-badge"' in meta_block
    assert 'id="current-system-distances"' in meta_block
