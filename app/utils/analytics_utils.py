"""
app/utils/analytics_utils.py
─────────────────────────────
Thin helpers that keep the analytics tables in sync.
Import and call these from your other controllers:

    from app.utils.analytics_utils import (
        increment_barcode_scan,
        increment_form_filled,
        increment_batch_processed,
    )

Each function is safe to call with or without an existing connection.
Pass `conn` if you already have one open so we don't open a second one.
All failures are swallowed with a print — analytics should never break
the primary controller logic.
"""

from datetime import date
from config.database import Database


# ─── internal helpers ──────────────────────────────────────────────────────────

def _get_conn():
    return Database().connect()


def _ensure_rows(cur, today):
    """Guarantee the singleton analytics row and today's daily row exist."""
    cur.execute(
        "INSERT IGNORE INTO analytics "
        "(id, total_batchers, total_barcodes_scanned) VALUES (1, 0, 0)"
    )
    cur.execute(
        "INSERT IGNORE INTO analytics_daily "
        "(stat_date, barcodes_scanned, batches_processed, forms_filled) "
        "VALUES (%s, 0, 0, 0)",
        (today,)
    )


# ─── public API ───────────────────────────────────────────────────────────────

def increment_barcode_scan(conn=None):
    """
    Call this whenever any barcode is scanned / looked up.

    WHERE TO ADD IN YOUR CODEBASE:
        barcode_controller.py — inside the route that handles barcode searches
        (e.g. GET /api/barcode/search  or  POST /api/barcode/scan)

    Example:
        from app.utils.analytics_utils import increment_barcode_scan
        # ... after a successful barcode lookup ...
        increment_barcode_scan()
    """
    owned = conn is None
    if owned:
        conn = _get_conn()
    if not conn:
        return
    try:
        cur = conn.cursor()
        today = date.today()
        _ensure_rows(cur, today)
        cur.execute(
            "UPDATE analytics "
            "SET total_barcodes_scanned = total_barcodes_scanned + 1 "
            "WHERE id = 1"
        )
        cur.execute(
            "UPDATE analytics_daily "
            "SET barcodes_scanned = barcodes_scanned + 1 "
            "WHERE stat_date = %s",
            (today,)
        )
        conn.commit()
    except Exception as e:
        print(f"[analytics] increment_barcode_scan failed: {e}")
    finally:
        cur.close()
        if owned and conn:
            conn.close()


def increment_form_filled(conn=None):
    """
    Call this when a new trolley form is submitted (batch created / trolley goes FULL).

    WHERE TO ADD IN YOUR CODEBASE:
        trolley_controller.py — inside the route that attaches data to a trolley
        (e.g. POST /api/trolley/attach  or  the route that sets state = 'FULL')

    Example:
        from app.utils.analytics_utils import increment_form_filled
        # ... after successfully updating trolley state to FULL ...
        increment_form_filled()
    """
    owned = conn is None
    if owned:
        conn = _get_conn()
    if not conn:
        return
    try:
        cur = conn.cursor()
        today = date.today()
        _ensure_rows(cur, today)
        cur.execute(
            "UPDATE analytics "
            "SET total_batchers = total_batchers + 1 "
            "WHERE id = 1"
        )
        cur.execute(
            "UPDATE analytics_daily "
            "SET forms_filled = forms_filled + 1 "
            "WHERE stat_date = %s",
            (today,)
        )
        conn.commit()
    except Exception as e:
        print(f"[analytics] increment_form_filled failed: {e}")
    finally:
        cur.close()
        if owned and conn:
            conn.close()


def increment_batch_processed(conn=None):
    """
    Call this when a batch completes a process stage
    (e.g. when a trolley is connected to an output barcode, or data moves to the next trolley).

    WHERE TO ADD IN YOUR CODEBASE:
        process_controller.py — inside the route that connects output barcode to a trolley
        (e.g. POST /api/process/connect  when event_type = 'process_output' or 'trolley_transferred')

    Example:
        from app.utils.analytics_utils import increment_batch_processed
        # ... after successfully recording a process_output or trolley transfer ...
        increment_batch_processed()
    """
    owned = conn is None
    if owned:
        conn = _get_conn()
    if not conn:
        return
    try:
        cur = conn.cursor()
        today = date.today()
        _ensure_rows(cur, today)
        cur.execute(
            "UPDATE analytics_daily "
            "SET batches_processed = batches_processed + 1 "
            "WHERE stat_date = %s",
            (today,)
        )
        conn.commit()
    except Exception as e:
        print(f"[analytics] increment_batch_processed failed: {e}")
    finally:
        cur.close()
        if owned and conn:
            conn.close()
