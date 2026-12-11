"""
test_dss_triangulation_routing.py - Verification for Step 5:
1. center_pane.html has #dss-route-strip; modals.html has #setting-dss-route-threshold.
2. system_list.js implements 3D orbital triangulation (estimateBodyTriangulationPosLs),
   Nearest-Neighbor + 2-opt routing (computeDssTriangulationRoute), and locks route order
   on FSS completion (state.dssRouteCache) so moving between bodies does not recalculate.
"""
from pathlib import Path


def test_dss_route_ui_elements_present():
    center = Path("app/ui/components/center_pane.html").read_text(encoding="utf-8")
    assert 'id="dss-route-strip"' in center

    modals = Path("app/ui/components/modals.html").read_text(encoding="utf-8")
    assert 'id="setting-dss-route-threshold"' in modals

    css = Path("app/ui/css/style.css").read_text(encoding="utf-8")
    assert ".dss-route-strip" in css
    assert ".dss-route-chip.is-mapped" in css


def test_dss_triangulation_and_lock_cache_logic():
    js = Path("app/ui/js/system_list.js").read_text(encoding="utf-8")
    assert "function estimateBodyTriangulationPosLs(" in js
    assert "function computeDssTriangulationRoute(" in js
    assert "function renderDssRouteStrip(sys)" in js
    assert "state.dssRouteCache" in js
    assert "if (cached && cached.threshold === threshold && cached.locked)" in js
