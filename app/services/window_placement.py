"""
window_placement.py - Where the LIVE window goes on screen (pure functions, no Win32).

All rectangles and offsets are physical screen pixels. A window rectangle is the
outer one SetWindowPos takes; `insets` is the invisible resize border Windows
keeps around it (left, top, right, bottom), so anchors apply to what is visible.
"""
import json
from pathlib import Path
from typing import NamedTuple, Optional, Sequence

ANCHORS = (
    "top-left", "top-center", "top-right",
    "middle-left", "center", "middle-right",
    "bottom-left", "bottom-center", "bottom-right",
)
AREAS = ("workarea", "screen")
SNAP_STEPS = (0, 5, 10)
MAX_OFFSET = 20000

# Overlay opacity in percent. The floor keeps the window from becoming invisible;
# the default matches the former fixed alpha of 205/255.
OPACITY_MIN = 30
OPACITY_MAX = 100
OPACITY_DEFAULT = 80

DEFAULT_PLACEMENT = {
    "enabled": False,
    "anchor": "top-left",
    "monitor": "",
    "offset_x": 0,
    "offset_y": 0,
    "area": "workarea",
    "snap": 0,
    # True while the offsets come from a manual drag rather than the settings UI
    "dragged": False,
}

NO_INSETS = (0, 0, 0, 0)


class Rect(NamedTuple):
    x: int
    y: int
    w: int
    h: int


class Monitor(NamedTuple):
    id: str
    bounds: Rect
    work: Rect
    primary: bool


def normalize(raw) -> dict:
    """A complete, valid settings dict from whatever the prefs file or the UI gave."""
    out = dict(DEFAULT_PLACEMENT)
    if not isinstance(raw, dict):
        return out
    for key in ("enabled", "dragged"):
        if isinstance(raw.get(key), bool):
            out[key] = raw[key]
    if raw.get("anchor") in ANCHORS:
        out["anchor"] = raw["anchor"]
    if raw.get("area") in AREAS:
        out["area"] = raw["area"]
    if isinstance(raw.get("monitor"), str):
        out["monitor"] = raw["monitor"]
    for key in ("offset_x", "offset_y"):
        try:
            out[key] = max(-MAX_OFFSET, min(MAX_OFFSET, int(raw.get(key, 0))))
        except (TypeError, ValueError, OverflowError):
            pass
    if raw.get("snap") in SNAP_STEPS:
        out["snap"] = int(raw["snap"])
    return out


def apply_patch(current: dict, patch: dict) -> dict:
    """Settings after a change made in the UI."""
    patch = dict(patch or {})
    patch.pop("dragged", None)
    merged = normalize({**current, **patch})
    if "offset_x" in patch or "offset_y" in patch:
        merged["dragged"] = False
    elif merged["anchor"] != current.get("anchor") and current.get("dragged"):
        # Offsets taken from a drag belong to the old anchor; a new preset starts at its edge
        merged.update(offset_x=0, offset_y=0, dragged=False)
    return merged


def _read_prefs_file(path: Path) -> dict:
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def load_placement(path: Path, mode: str) -> dict:
    section = _read_prefs_file(path).get("placement")
    return normalize(section.get(mode) if isinstance(section, dict) else None)


def save_placement(path: Path, mode: str, placement: dict) -> None:
    """Writes one app mode's settings, keeping every other key in the file."""
    data = _read_prefs_file(path)
    section = data.get("placement")
    if not isinstance(section, dict):
        section = {}
    section[mode] = normalize(placement)
    data["placement"] = section
    Path(path).write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def overlay_max_height(current: int, fitted: bool, expanded: int) -> int:
    """Height limit of the overlay, from the window as it was when the overlay started.

    A window that had auto-shrunk to its content gets back the height it last had
    before shrinking; otherwise its own height is the limit.
    """
    return max(current, expanded) if fitted else current


def overlay_fit_height(target: int, minimum: int, maximum: int, current: int, dead_band: int) -> int:
    """Overlay height for content `target` tall. A shrink within dead_band is ignored."""
    maximum = max(minimum, maximum)
    height = max(minimum, min(target, maximum))
    if 0 < current - height <= dead_band and current <= maximum:
        return current
    return height


def clamp_opacity(value) -> int:
    """A percentage typed or dragged in the UI, brought into range."""
    try:
        return max(OPACITY_MIN, min(OPACITY_MAX, int(round(float(value)))))
    except (TypeError, ValueError, OverflowError):
        return OPACITY_DEFAULT


def load_opacity(path: Path, mode: str) -> int:
    """The saved percentage; a missing, damaged or out-of-range one gives the default."""
    section = _read_prefs_file(path).get("overlay_opacity")
    value = section.get(mode) if isinstance(section, dict) else None
    if type(value) is int and OPACITY_MIN <= value <= OPACITY_MAX:
        return value
    return OPACITY_DEFAULT


def save_opacity(path: Path, mode: str, percent) -> None:
    """Writes one app mode's opacity, keeping every other key in the file."""
    data = _read_prefs_file(path)
    section = data.get("overlay_opacity")
    if not isinstance(section, dict):
        section = {}
    section[mode] = clamp_opacity(percent)
    data["overlay_opacity"] = section
    Path(path).write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def select_monitor(monitors: Sequence[Monitor], monitor_id: str) -> Monitor:
    """The saved monitor, or the primary one when it is not connected."""
    for mon in monitors:
        if mon.id == monitor_id:
            return mon
    return next((m for m in monitors if m.primary), monitors[0])


def monitor_of(monitors: Sequence[Monitor], rect: Rect) -> Monitor:
    """The monitor holding most of the window (the primary one when it is off all of them)."""
    def overlap(mon: Monitor) -> int:
        b = mon.bounds
        w = min(rect.x + rect.w, b.x + b.w) - max(rect.x, b.x)
        h = min(rect.y + rect.h, b.y + b.h) - max(rect.y, b.y)
        return max(0, w) * max(0, h)

    best = max(monitors, key=overlap)
    return best if overlap(best) > 0 else select_monitor(monitors, "")


def reference_area(monitor: Monitor, area: str) -> Rect:
    return monitor.bounds if area == "screen" else monitor.work


def _anchor_origin(area: Rect, anchor: str, width: int, height: int, ox: int, oy: int):
    """Top-left of the visible window. Offsets are margins inward from an edge,
    or a shift from the middle on a centered axis."""
    if anchor.endswith("left"):
        x = area.x + ox
    elif anchor.endswith("right"):
        x = area.x + area.w - width - ox
    else:
        x = area.x + (area.w - width) // 2 + ox

    if anchor.startswith("top"):
        y = area.y + oy
    elif anchor.startswith("bottom"):
        y = area.y + area.h - height - oy
    else:
        y = area.y + (area.h - height) // 2 + oy
    return x, y


def place(area: Rect, anchor: str, size, offset=(0, 0), min_size=(0, 0), insets=NO_INSETS) -> Rect:
    """The window rectangle for an anchor, rebuilt from the area every time.

    The size is kept at least min_size and, above that, within the area.
    """
    left, top, right, bottom = insets
    width = max(int(min_size[0]), min(int(size[0]), area.w + left + right))
    height = max(int(min_size[1]), min(int(size[1]), area.h + top + bottom))
    vis_w, vis_h = width - left - right, height - top - bottom
    x, y = _anchor_origin(area, anchor, vis_w, vis_h, int(offset[0]), int(offset[1]))
    x = max(area.x, min(x, area.x + area.w - vis_w))
    y = max(area.y, min(y, area.y + area.h - vis_h))
    return Rect(x - left, y - top, width, height)


def offsets_from_rect(area: Rect, anchor: str, rect: Rect, insets=NO_INSETS):
    """The inverse of place(): the offsets that keep the window where it is."""
    left, top, right, bottom = insets
    vis_w, vis_h = rect.w - left - right, rect.h - top - bottom
    base_x, base_y = _anchor_origin(area, anchor, vis_w, vis_h, 0, 0)
    ox = rect.x + left - base_x
    oy = rect.y + top - base_y
    if anchor.endswith("right"):
        ox = -ox
    if anchor.startswith("bottom"):
        oy = -oy
    return ox, oy


def snap_rect(area: Rect, rect: Rect, step: int, insets=NO_INSETS) -> Rect:
    """Rounds the visible top-left to a grid that starts at the area's corner."""
    if step <= 0:
        return rect
    left, top = insets[0], insets[1]

    def nearest(value: int) -> int:
        return (value + step // 2) // step * step

    x = area.x + nearest(rect.x + left - area.x) - left
    y = area.y + nearest(rect.y + top - area.y) - top
    return rect._replace(x=x, y=y)


def drag_end(placement: dict, monitors: Sequence[Monitor], start: Rect, end: Rect,
             insets=NO_INSETS) -> Optional[tuple]:
    """What a finished manual move or resize changes.

    Returns (new_placement_or_None, rect_to_move_to_or_None), or None when
    nothing is to be done (window not moved, or neither pin nor snap is on).
    """
    if start == end or not (placement["enabled"] or placement["snap"]):
        return None
    monitor = monitor_of(monitors, end)
    area = reference_area(monitor, placement["area"])
    rect = end
    if (start.w, start.h) == (end.w, end.h):
        rect = snap_rect(area, end, placement["snap"], insets)

    if not placement["enabled"]:
        return (None, rect) if rect != end else None

    offset = offsets_from_rect(area, placement["anchor"], rect, insets)
    rect = place(area, placement["anchor"], (rect.w, rect.h), offset, insets=insets)
    ox, oy = offsets_from_rect(area, placement["anchor"], rect, insets)
    updated = dict(placement, monitor=monitor.id, offset_x=ox, offset_y=oy, dragged=True)
    return updated, (rect if rect != end else None)
