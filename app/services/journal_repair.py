"""One-time repair of databases built before v1.1.6.2.

Older versions could skip journal content (a journal rewritten in place or
containing NUL gaps) and counted every game login as a system visit.

prepare() must run before the startup parse (backup + row markers),
run() after it (re-read skipped journals, recount visits).
"""
import glob
import json
import os
import shutil
import sqlite3
from collections import defaultdict
from datetime import datetime
from pathlib import Path

from app.db import database

DONE_KEY = "journal_repair_v1"
MARKS_KEY = "journal_repair_v1_marks"
BACKUP_NAME = "elite_journal.backup-before-repair.db"

# Tables where reading a journal again inserts the same record twice,
# with the columns that identify one record
_APPEND_TABLES = {
    "scanned_organics": ("system_address", "body_id", "scan_type", "species", "variant", "timestamp"),
    "surface_mining_activities": ("system_address", "material_name", "count", "timestamp"),
    "codex_entries": ("system_address", "name", "timestamp"),
}


def _get_meta(conn, key):
    row = conn.execute("SELECT value FROM db_meta WHERE key = ?", (key,)).fetchone()
    return row[0] if row else None


def _set_meta(conn, key, value):
    conn.execute(
        "INSERT OR REPLACE INTO db_meta (key, value, updated_at) VALUES (?, ?, ?)",
        (key, value, datetime.now().isoformat()),
    )
    conn.commit()


def _backup(conn):
    """Copies the database next to itself; an existing backup is kept as the older state."""
    db_path = Path(database.DB_PATH)
    target = db_path.parent / BACKUP_NAME
    if target.exists():
        return
    size = sum(p.stat().st_size for p in (db_path, Path(f"{db_path}-wal")) if p.exists())
    free = shutil.disk_usage(db_path.parent).free
    if free < size * 1.2:
        raise OSError(
            f"Not enough disk space to back up the database "
            f"({size // 1_000_000} MB needed, {free // 1_000_000} MB free)."
        )
    tmp = target.with_suffix(".tmp")
    tmp.unlink(missing_ok=True)
    dst = sqlite3.connect(str(tmp))
    try:
        conn.backup(dst)
    finally:
        dst.close()
    os.replace(tmp, target)


def prepare(conn) -> bool:
    """Returns True when this database still has to be repaired."""
    if _get_meta(conn, DONE_KEY):
        return False
    if _get_meta(conn, MARKS_KEY):
        return True  # resuming an interrupted repair
    if conn.execute("SELECT 1 FROM systems LIMIT 1").fetchone() is None:
        _set_meta(conn, DONE_KEY, "1")  # new database: nothing to repair
        return False
    _backup(conn)
    marks = {
        table: conn.execute(f"SELECT COALESCE(MAX(id), 0) FROM {table}").fetchone()[0]
        for table in _APPEND_TABLES
    }
    _set_meta(conn, MARKS_KEY, json.dumps(marks))
    return True


def _survey(conn, files, progress_callback=None):
    """Finds journals holding records the database lacks, and collects jump evidence."""
    visits = {(a, t) for a, t in conn.execute("SELECT system_address, timestamp FROM visits")}
    systems = {r[0] for r in conn.execute("SELECT system_address FROM systems")}
    bodies = {(a, b) for a, b in conn.execute("SELECT system_address, body_id FROM bodies")}
    jumps = defaultdict(set)
    latest = {}
    affected = []

    for idx, fpath in enumerate(files, start=1):
        missing = False
        with open(fpath, "rb") as f:
            for raw in f:
                if b"SystemAddress" not in raw:
                    continue
                try:
                    data = json.loads(raw.replace(b"\x00", b"").decode("utf-8", errors="replace"))
                    event = data.get("event")
                    addr = data.get("SystemAddress")
                    ts = data.get("timestamp") or ""
                except Exception:
                    continue
                if event in ("FSDJump", "Location", "CarrierJump") and addr and data.get("StarSystem"):
                    latest[addr] = max(latest.get(addr, ""), ts)
                    if event != "Location":
                        jumps[addr].add(ts)
                    if addr not in systems or (event == "FSDJump" and (addr, ts) not in visits):
                        missing = True
                elif event == "Scan" and addr and (data.get("StarType") or data.get("PlanetClass")):
                    if data.get("BodyID") is not None and (addr, data["BodyID"]) not in bodies:
                        missing = True
        if missing:
            affected.append(fpath)
        if progress_callback:
            progress_callback(idx, len(files), Path(fpath).name)

    for addr, ts in visits:
        jumps[addr].add(ts)
    return affected, jumps, latest


def _remove_duplicates(conn, marks):
    """Drops rows inserted since prepare() that repeat a row which was already there."""
    for table, cols in _APPEND_TABLES.items():
        same = " AND ".join(f"o.{c} IS n.{c}" for c in cols)
        conn.execute(
            f"DELETE FROM {table} WHERE id IN (SELECT n.id FROM {table} n WHERE n.id > ? "
            f"AND EXISTS (SELECT 1 FROM {table} o WHERE o.id <= ? AND {same}))",
            (marks[table], marks[table]),
        )


def _recount_visits(conn, jumps, latest) -> int:
    """Sets visit_count from recorded jumps. Systems without any evidence, shared and
    external systems are left as they are."""
    rows = conn.execute("""
        SELECT system_address, visit_count, last_visited FROM systems
        WHERE visit_count > 0 AND COALESCE(is_shared, 0) = 0 AND COALESCE(is_external, 0) = 0
    """).fetchall()
    changed = 0
    for addr, count, last_visited in rows:
        if addr not in latest and addr not in jumps:
            continue
        want = max(1, len(jumps.get(addr, ())))
        new_last = max(last_visited or "", latest.get(addr, ""))
        if want != count or new_last != last_visited:
            conn.execute(
                "UPDATE systems SET visit_count = ?, last_visited = ? WHERE system_address = ?",
                (want, new_last, addr),
            )
            changed += 1
    return changed


def run(parser, journal_dir, progress_callback=None, only_parsed: bool = False) -> dict:
    """Re-reads journals with missing records and recounts visits.
    Marks the repair as done only when every step succeeded.
    only_parsed: never import a journal this database has not read before (LIVE)."""
    conn = parser.conn
    files = sorted(glob.glob(os.path.join(str(journal_dir), "Journal.*.log")))
    if not files:
        return {"skipped": True}  # journal folder not available: try again next launch

    affected, jumps, latest = _survey(conn, files, progress_callback)

    if only_parsed:
        parsed = {r[0] for r in conn.execute("SELECT filename FROM parsed_files")}
        affected = [f for f in affected if Path(f).name in parsed]

    unread = 0
    for idx, fpath in enumerate(affected, start=1):
        # Uncommitted until parse_file commits, so an interruption keeps the history row
        conn.execute("DELETE FROM parsed_files WHERE filename = ?", (Path(fpath).name,))
        parser.parse_file(fpath)
        if conn.execute("SELECT 1 FROM parsed_files WHERE filename = ?", (Path(fpath).name,)).fetchone() is None:
            conn.rollback()  # file not readable right now
            unread += 1
        if progress_callback:
            progress_callback(idx, len(affected), Path(fpath).name)

    _remove_duplicates(conn, json.loads(_get_meta(conn, MARKS_KEY)))
    changed = _recount_visits(conn, jumps, latest)
    conn.commit()
    database.invalidate_celestial_stats_cache()
    if not unread:
        _set_meta(conn, DONE_KEY, "1")
    return {"files_reread": len(affected) - unread, "files_unread": unread, "systems_updated": changed}
