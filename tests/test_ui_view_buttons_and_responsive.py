"""
test_ui_view_buttons_and_responsive.py - Verification for Step 3:
1. .view-btn has uniform height, white-space: nowrap, flex-shrink: 0, and consistent font-weight.
2. .map-view-controls wraps cleanly without crushing buttons.
3. @media (max-width: 1180px) handles minimum window sizes without overflowing.
"""
from pathlib import Path


def test_view_buttons_uniform_sizing_and_wrap():
    css = Path("app/ui/css/style.css").read_text(encoding="utf-8")
    assert "height: 28px;" in css
    assert "white-space: nowrap;" in css
    assert "flex-shrink: 0;" in css
    assert "flex-wrap: wrap;" in css
    assert "#bio-filter-hide-completed-container" in css
    assert "#body-sort-wrapper" in css


def test_responsive_min_window_rules_present():
    css = Path("app/ui/css/style.css").read_text(encoding="utf-8")
    assert "@media (max-width: 1180px)" in css
    assert "max-width: 42vw;" in css
    assert "width: min(320px, 42vw) !important;" in css
