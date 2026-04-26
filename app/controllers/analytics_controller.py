"""
app/controllers/analytics_controller.py
────────────────────────────────────────
Analytics Blueprint — all endpoints used by the /home dashboard.

Routes
------
GET  /api/analytics/stats       → KPI cards data
GET  /api/analytics/throughput  → last 14 days of daily stats (chart)
GET  /api/analytics/notes       → last 20 notes
POST /api/analytics/notes       → save a new note
"""

from flask import Blueprint, jsonify, request
from config.database import Database
from datetime import date

analytics_bp = Blueprint('analytics', __name__)


# ─── helper ───────────────────────────────────────────────────────────────────

def _conn():
    db = Database()
    return db.connect()


# ─── GET /api/analytics/stats ─────────────────────────────────────────────────

@analytics_bp.route('/stats', methods=['GET'])
def get_stats():
    conn = _conn()
    if not conn:
        return jsonify({'success': False, 'message': 'Database connection failed'}), 500
    try:
        cur   = conn.cursor(dictionary=True)
        today = date.today()

        # ── singleton analytics row ──────────────────────────────────────────
        cur.execute("SELECT * FROM analytics WHERE id = 1")
        an = cur.fetchone() or {'total_batchers': 0, 'total_barcodes_scanned': 0}

        # ── today's daily stats ──────────────────────────────────────────────
        cur.execute(
            "SELECT * FROM analytics_daily WHERE stat_date = %s", (today,)
        )
        td = cur.fetchone() or {
            'barcodes_scanned': 0,
            'batches_processed': 0,
            'forms_filled': 0
        }

        # ── avg barcodes/day (all previous days, excluding today) ────────────
        cur.execute(
            "SELECT COALESCE(AVG(barcodes_scanned), 0) AS avg_bc "
            "FROM analytics_daily WHERE stat_date < %s",
            (today,)
        )
        avg_bc    = float(cur.fetchone()['avg_bc'])
        today_bc  = td['barcodes_scanned']
        bc_diff   = today_bc - avg_bc
        bc_pct    = round((bc_diff / avg_bc * 100) if avg_bc > 0 else 0, 1)

        # ── process counts (live, from process_barcodes) ─────────────────────
        cur.execute(
            "SELECT COUNT(*) AS cnt FROM process_barcodes "
            "WHERE process_type = 'input'"
        )
        total_proc = cur.fetchone()['cnt']

        cur.execute(
            "SELECT COUNT(*) AS cnt FROM process_barcodes "
            "WHERE process_type = 'input' AND state = 'IN_PROCESS'"
        )
        active_proc = cur.fetchone()['cnt']
        idle_proc   = total_proc - active_proc

        # ── trolley fleet (live) ─────────────────────────────────────────────
        cur.execute("SELECT COUNT(*) AS cnt FROM trolley_barcodes")
        total_tr = cur.fetchone()['cnt']

        cur.execute("SELECT COUNT(*) AS cnt FROM trolley_barcodes WHERE state = 'FULL'")
        full_tr  = cur.fetchone()['cnt']
        idle_tr  = total_tr - full_tr

        util_pct = round((active_proc / total_proc * 100) if total_proc > 0 else 0, 1)

        return jsonify({
            'success': True,
            'data': {
                # KPI cards
                'forms_today':        td['forms_filled'],
                'barcodes_today':     today_bc,
                'barcodes_avg_diff':  bc_pct,            # positive = above average
                'barcodes_avg':       round(avg_bc, 1),
                'barcodes_total':     an['total_barcodes_scanned'],
                'total_batchers':     an['total_batchers'],

                # Process / machine utilization
                'total_processes':    total_proc,
                'active_processes':   active_proc,
                'idle_processes':     idle_proc,
                'machine_util_pct':   util_pct,

                # Trolley fleet (for pie chart)
                'total_trolleys':     total_tr,
                'full_trolleys':      full_tr,
                'idle_trolleys':      idle_tr,
            }
        })

    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500
    finally:
        cur.close()
        conn.close()


# ─── GET /api/analytics/throughput ────────────────────────────────────────────

@analytics_bp.route('/throughput', methods=['GET'])
def get_throughput():
    conn = _conn()
    if not conn:
        return jsonify({'success': False, 'message': 'Database connection failed'}), 500
    try:
        cur = conn.cursor(dictionary=True)
        cur.execute(
            "SELECT stat_date, batches_processed, barcodes_scanned, forms_filled "
            "FROM analytics_daily "
            "ORDER BY stat_date DESC "
            "LIMIT 14"
        )
        rows = list(reversed(cur.fetchall()))
        data = [
            {
                'date':      r['stat_date'].strftime('%d %b'),
                'full_date': r['stat_date'].strftime('%d %b %Y'),
                'batches':   r['batches_processed'],
                'barcodes':  r['barcodes_scanned'],
                'forms':     r['forms_filled'],
            }
            for r in rows
        ]
        return jsonify({'success': True, 'data': data})

    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500
    finally:
        cur.close()
        conn.close()


# ─── GET /api/analytics/notes ─────────────────────────────────────────────────

@analytics_bp.route('/notes', methods=['GET'])
def get_notes():
    conn = _conn()
    if not conn:
        return jsonify({'success': False, 'message': 'Database connection failed'}), 500
    try:
        cur = conn.cursor(dictionary=True)
        cur.execute(
            "SELECT * FROM analytics_notes ORDER BY created_at DESC LIMIT 20"
        )
        notes = cur.fetchall()
        for n in notes:
            n['created_at'] = n['created_at'].strftime('%d %b %Y, %H:%M')
        return jsonify({'success': True, 'data': notes})

    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500
    finally:
        cur.close()
        conn.close()


# ─── POST /api/analytics/notes ────────────────────────────────────────────────

@analytics_bp.route('/notes', methods=['POST'])
def add_note():
    conn = _conn()
    if not conn:
        return jsonify({'success': False, 'message': 'Database connection failed'}), 500
    try:
        body = request.get_json() or {}
        text = (body.get('note_text') or '').strip()
        if not text:
            return jsonify({'success': False, 'message': 'Note text cannot be empty'}), 400

        cur = conn.cursor()
        cur.execute(
            "INSERT INTO analytics_notes (note_text) VALUES (%s)", (text,)
        )
        conn.commit()
        return jsonify({'success': True, 'message': 'Note saved successfully'})

    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500
    finally:
        cur.close()
        conn.close()
