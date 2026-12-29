"""
test_live_v115_features.py - Verification for v1.1.5 features:
1. Credits modal links to SuzuneYonaki/ED_GALACTIC_MEMOIR.
2. Live Celestial tab shows BIO badge before GEO badge for landable non-star bodies.
3. System Bio payout box includes total BIO count and high-value BIO planets column.
4. Settings modal includes header display customization checkboxes and CSS hide classes.
5. Narrow-width responsive rules support compact 500px+ Live windows.
"""
from pathlib import Path


def test_credits_modal_uses_current_repo_url():
    html = Path("app/ui/components/modals.html").read_text(encoding="utf-8")
    assert "https://github.com/SuzuneYonaki/ED_GALACTIC_MEMOIR" in html
    assert "ED_Journal_Analyzer" not in html


def test_live_celestial_bio_badge_before_geo():
    js = Path("app/ui/js/app.js").read_text(encoding="utf-8")
    bio_idx = js.index("state.appMode === 'live' && body.landable && !body.star_type && body.bio_signals > 0")
    geo_idx = js.index("if (body.geo_signals > 0)")
    assert bio_idx < geo_idx
    assert "🌱 BIO:" in js


def test_bio_payout_box_total_count_and_high_value_column():
    html = Path("app/ui/components/center_pane.html").read_text(encoding="utf-8")
    assert 'id="current-system-bio-total-count"' in html
    assert 'id="system-bio-high-value-col"' in html
    assert 'id="current-system-bio-high-value-list"' in html

    js = Path("app/ui/js/system_list.js").read_text(encoding="utf-8")
    assert "current-system-bio-total-count" in js
    assert "system-bio-high-value-col" in js


def test_header_display_customization_settings_and_css():
    html = Path("app/ui/components/modals.html").read_text(encoding="utf-8")
    for pref in ("showRegion", "showDistances", "showEdsmBadge", "showCoords", "showCopyBtn", "showScanPayouts", "showBioPayouts"):
        assert f'data-hdr-pref="{pref}"' in html

    css = Path("app/ui/css/style.css").read_text(encoding="utf-8")
    assert "body.hide-hdr-region" in css
    assert "body.hide-hdr-edsm" in css
    assert "body.mode-live .btn-live-compact" in css
    assert "@media (max-width: 780px)" in css

    js = Path("app/ui/js/app.js").read_text(encoding="utf-8")
    assert "function initHeaderDisplaySettingsUI()" in js
    assert "function applyHeaderDisplayPrefs(prefs)" in js
    assert "window.ttsState = ttsState" in js

    sys_js = Path("app/ui/js/system_list.js").read_text(encoding="utf-8")
    assert "Number(activeTts.highBioThreshold)" in sys_js


def test_live_hides_rarity_and_export_addons():
    js = Path("app/ui/js/app.js").read_text(encoding="utf-8")
    assert "const liveHiddenAddons = new Set(['rarity_scorer', 'export_share']);" in js
    assert "if (state.appMode === 'live')" in js


def test_live_center_vertical_splitter():
    html = Path("app/ui/components/center_pane.html").read_text(encoding="utf-8")
    assert 'id="center-header-collapsible"' in html
    assert 'id="center-view-splitter"' in html

    css = Path("app/ui/css/style.css").read_text(encoding="utf-8")
    assert ".center-header-collapsible" in css
    assert "body.mode-live .center-view-splitter" in css

    js = Path("app/ui/js/app.js").read_text(encoding="utf-8")
    assert "function initCenterVerticalSplitter()" in js
    assert "gm_live_center_header_height" in js


def test_header_scanned_count_badge_next_to_system_name():
    html = Path("app/ui/components/center_pane.html").read_text(encoding="utf-8")
    sys_name_idx = html.index('id="current-system-name"')
    badge_idx = html.index('id="header-body-count-badge"')
    assert sys_name_idx < badge_idx

    sys_js = Path("app/ui/js/system_list.js").read_text(encoding="utf-8")
    assert "header-body-count-badge" in sys_js
    assert 'id="btn-copy-system"' not in html


def test_minimized_header_wraps_and_overlay_prioritizes_view_or_bio():
    css = Path("app/ui/css/style.css").read_text(encoding="utf-8")
    assert "@media (max-width: 620px), (max-height: 240px)" in css
    assert "flex-wrap: wrap !important;" in css
    assert "body.live-overlay-active.live-view-is-open .system-total-payout" in css
    assert "body.live-overlay-active.live-view-is-open #current-system-coords" in css

    js = Path("app/ui/js/app.js").read_text(encoding="utf-8")
    assert "live-view-is-open" in js


def test_settings_modal_has_ui_elements_reset():
    modals = Path("app/ui/components/modals.html").read_text(encoding="utf-8")
    assert 'id="btn-reset-ui-elements"' in modals

    js = Path("app/ui/js/app.js").read_text(encoding="utf-8")
    assert "window.resetAllUIElements" in js
    assert "gm_live_center_header_height" in js


def test_header_ui_reset_button_left_of_lang_switch():
    header = Path("app/ui/components/header.html").read_text(encoding="utf-8")
    reset_idx = header.index('id="btn-header-ui-reset"')
    lang_idx = header.index('class="lang-switch-group"')
    assert reset_idx < lang_idx

    js = Path("app/ui/js/app.js").read_text(encoding="utf-8")
    assert "btn-header-ui-reset" in js
    assert "uiResetArmed" in js
    assert "ui-reset-confirm-overlay" in js


def test_high_value_bio_requires_actual_bio_signals():
    sys_js = Path("app/ui/js/system_list.js").read_text(encoding="utf-8")
    assert "const actualBioSignals = Number(b.bio_signals || 0);" in sys_js
    assert "if (actualBioSignals <= 0) return;" in sys_js


def test_live_and_settings_i18n_keys_present():
    i18n_js = Path("app/ui/js/i18n.js").read_text(encoding="utf-8")
    for key in (
        "btn_pin_top",
        "btn_live_overlay",
        "bio_high_value_short",
        "dss_route_label",
        "settings_hdr_display_title",
        "settings_live_close_title",
        "settings_dss_thresh_title",
    ):
        assert f"{key}:" in i18n_js


def test_mode_switch_button_moved_to_settings_modal():
    header = Path("app/ui/components/header.html").read_text(encoding="utf-8")
    modals = Path("app/ui/components/modals.html").read_text(encoding="utf-8")
    assert 'id="btn-switch-app-mode"' not in header
    assert 'id="btn-switch-app-mode"' in modals
    assert 'class="settings-tabs" style="display: flex; flex-wrap: wrap;' in modals


def test_min_size_and_overlay_top_left_packing():
    run_py = Path("run.py").read_text(encoding="utf-8")
    assert "min_size=(500, 180) if is_live_mode else (1024, 660)" in run_py
    css = Path("app/ui/css/style.css").read_text(encoding="utf-8")
    assert "body.live-overlay-active .system-header-bar" in css
    assert "body.mode-live.live-view-is-open:not(.live-overlay-active) .system-total-payout" in css








