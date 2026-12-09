"""
test_ui_header_badge_cleanup.py - Verification for Step 4:
1. center_pane.html uses .system-header-meta-row for compact meta badges.
2. system_list.js groups header landmark distances via generateHeaderDistanceSummary into .header-dist-pill.
3. style.css compacts header badges and hides #current-system-physics-badge in Live mode.
"""
from pathlib import Path


def test_center_pane_has_system_header_meta_row():
    html = Path("app/ui/components/center_pane.html").read_text(encoding="utf-8")
    assert 'class="system-header-meta-row"' in html


def test_system_list_groups_header_distances():
    js = Path("app/ui/js/system_list.js").read_text(encoding="utf-8")
    assert "function generateHeaderDistanceSummary(sys)" in js
    assert "header-dist-pill" in js
    assert "distEl.innerHTML = generateHeaderDistanceSummary(sys);" in js


def test_style_css_compacts_header_badges_and_hides_physics_in_live():
    css = Path("app/ui/css/style.css").read_text(encoding="utf-8")
    assert "body.mode-live #current-system-physics-badge" in css
    assert ".system-header-meta-row .tag-badge" in css
    assert ".header-dist-pill" in css
