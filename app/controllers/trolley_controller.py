from app.utils.analytics_utils import increment_form_filled
from flask import Blueprint, request, jsonify
from config.database import Database
from core.time_engine import TimeService, TimeEngine

trolley_bp = Blueprint('trolley', __name__)
db = Database()

@trolley_bp.route('/attach', methods=['POST'])
def attach_trolley():
    """
    Attach data to a trolley barcode
    Uses TimeService for consistent timestamps
    """
    try:
        data = request.get_json()
        barcode = data.get('barcode')
        
        def clean_optional(value):
            if value is None:
                return None
            if isinstance(value, str):
                value = value.strip()
                return value if value != '' else None
            return value

        # Extract all parameters; barcode is required, everything else is optional
        customer_name = clean_optional(data.get('customerName'))
        lot_number = clean_optional(data.get('lotNumber') or data.get('greigeSort'))
        design_name = clean_optional(data.get('designName'))
        design_number = clean_optional(data.get('designNumber'))
        grey_width = clean_optional(data.get('greyWidth'))
        finish_width = clean_optional(data.get('finishWidth'))
        fabric_quality = clean_optional(data.get('fabricQuality') or data.get('quality'))
        total_trolley = clean_optional(data.get('totalTrolley') or data.get('quantity'))
        meters = clean_optional(data.get('meters'))
        matching = clean_optional(data.get('matching') or data.get('color'))
        order_receive_date = clean_optional(data.get('orderReceiveDate'))
        grey_receive_date = clean_optional(data.get('greyReceiveDate'))
        remarks = clean_optional(data.get('remarks'))
        pack_instructions = clean_optional(data.get('packInstructions'))

        if not barcode:
            return jsonify({'success': False, 'message': 'Barcode is required'}), 400

        # ⭐ TIME ENGINE: Get current timestamp
        current_time = TimeService.get_db_timestamp()

        # Check if trolley exists
        existing = db.fetch_one('SELECT * FROM trolley_barcodes WHERE barcode = %s', (barcode,))

        # Prepare operations for transaction
        operations = []

        if existing:
            # Update existing trolley with TimeService timestamp
            operations.append((
                """UPDATE trolley_barcodes SET 
                state = 'FULL',
                customer_name = %s, lot_number = %s, design_name = %s, design_number = %s,
                grey_width = %s, finish_width = %s, fabric_quality = %s, total_trolley = %s,
                meters = %s, matching = %s, order_receive_date = %s, grey_receive_date = %s,
                remarks = %s, pack_instructions = %s, attached_at = %s
                WHERE barcode = %s""",
                (customer_name, lot_number, design_name, design_number, grey_width, finish_width,
                 fabric_quality, total_trolley, meters, matching, order_receive_date,
                 grey_receive_date, remarks, pack_instructions, current_time, barcode)
            ))
        else:
            # Insert new trolley with TimeService timestamp
            operations.append((
                """INSERT INTO trolley_barcodes 
                (barcode, state, customer_name, lot_number, design_name, design_number, grey_width,
                 finish_width, fabric_quality, total_trolley, meters, matching,
                 order_receive_date, grey_receive_date, remarks, pack_instructions, attached_at, created_at) 
                VALUES (%s, 'FULL', %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
                (barcode, customer_name, lot_number, design_name, design_number, grey_width,
                 finish_width, fabric_quality, total_trolley, meters, matching,
                 order_receive_date, grey_receive_date, remarks, pack_instructions, current_time, current_time)
            ))

        # Record in history with TimeService timestamp
        operations.append((
            """INSERT INTO tracking_history 
            (event_type, customer_name, lot_number, design_name, design_number, grey_width,
             finish_width, fabric_quality, total_trolley, meters, matching, order_receive_date,
             grey_receive_date, remarks, pack_instructions, trolley_barcode, input_trolley, status, created_at) 
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
            ('trolley_attached', customer_name, lot_number, design_name, design_number,
             grey_width, finish_width, fabric_quality, total_trolley, meters, matching,
             order_receive_date, grey_receive_date, remarks, pack_instructions, barcode, barcode, 'initiated', current_time)
        ))

        # Execute all operations in a single transaction
        db.execute_transaction(operations)

        # ✅ Increment form filled counter after successful database operation
        increment_form_filled()

        return jsonify({
            'success': True, 
            'message': 'Trolley data attached successfully',
            'data': {
                'barcode': barcode,
                'state': 'FULL',
                'customerName': customer_name,
                'lotNumber': lot_number,
                'designName': design_name,
                'designNumber': design_number,
                'greyWidth': grey_width,
                'finishWidth': finish_width,
                'fabricQuality': fabric_quality,
                'totalTrolley': total_trolley,
                'meters': meters,
                'matching': matching,
                'orderReceiveDate': order_receive_date,
                'greyReceiveDate': grey_receive_date,
                'remarks': remarks,
                'packInstructions': pack_instructions,
                'timestamp': TimeService.format_for_display(current_time)
            }
        })
    except Exception as e:
        print(f"Attach trolley error: {e}")
        import traceback
        traceback.print_exc()
        return jsonify({'success': False, 'message': f'Server error: {str(e)}'}), 500

@trolley_bp.route('/check/<barcode>', methods=['GET'])
def check_trolley(barcode):
    """
    Check trolley status
    Returns: trolley data if FULL, empty status if EMPTY
    """
    try:
        trolley = db.fetch_one('SELECT * FROM trolley_barcodes WHERE barcode = %s', (barcode,))
        
        if trolley:
            is_empty = trolley['state'] == 'EMPTY'
            return jsonify({
                'success': True, 
                'exists': True, 
                'data': trolley if not is_empty else None,
                'isEmpty': is_empty,
                'state': trolley['state']
            })
        else:
            return jsonify({
                'success': True, 
                'exists': False, 
                'isEmpty': True,
                'state': 'EMPTY'
            })
    except Exception as e:
        print(f"Check trolley error: {e}")
        import traceback
        traceback.print_exc()
        return jsonify({'success': False, 'message': f'Server error: {str(e)}'}), 500

@trolley_bp.route('/clear/<barcode>', methods=['POST'])
def clear_trolley(barcode):
    """
    Manually clear a trolley (set to EMPTY state)
    """
    try:
        # Clear all data and set state to EMPTY
        db.execute_query(
            """UPDATE trolley_barcodes SET
            state = 'EMPTY',
            customer_name = NULL, lot_number = NULL, design_name = NULL,
            design_number = NULL, grey_width = NULL, finish_width = NULL, fabric_quality = NULL,
            total_trolley = NULL, meters = NULL, matching = NULL, order_receive_date = NULL,
            grey_receive_date = NULL, remarks = NULL, pack_instructions = NULL, attached_at = NULL
            WHERE barcode = %s""",
            (barcode,))

        return jsonify({'success': True, 'message': f'Trolley {barcode} cleared successfully'})
    except Exception as e:
        print(f"Clear trolley error: {e}")
        import traceback
        traceback.print_exc()
        return jsonify({'success': False, 'message': f'Server error: {str(e)}'}), 500


@trolley_bp.route('/info', methods=['GET'])
def trolley_info():
    """API: List all trolleys with derived status, completed-process count and last activity.

    Status rules (derived, not stored):
    - In Process: trolley exists in process_trolleys with state='IN_PROCESS'
    - Free: trolley is not attached to any process
    """
    try:
        now_utc = TimeService.get_db_timestamp()

        trolleys = db.fetch_all(
            "SELECT barcode, state, attached_at FROM trolley_barcodes ORDER BY barcode ASC"
        )

        process_stats_rows = db.fetch_all(
            """SELECT
                pt.trolley_barcode,
                SUM(CASE WHEN pt.state = 'COMPLETED' THEN 1 ELSE 0 END) AS completed_count,
                MAX(CASE WHEN pt.state = 'IN_PROCESS' THEN pt.process_barcode END) AS active_process_barcode,
                MAX(CASE WHEN pt.state = 'IN_PROCESS' THEN pt.input_time END) AS active_input_time,
                MAX(pt.input_time) AS last_input_time,
                MAX(pt.output_time) AS last_output_time,
                (SELECT pb.process_name 
                 FROM process_trolleys pt2 
                 JOIN process_barcodes pb ON pt2.process_barcode = pb.barcode 
                 WHERE pt2.trolley_barcode = pt.trolley_barcode AND pt2.state = 'COMPLETED' 
                 ORDER BY pt2.output_time DESC LIMIT 1) AS last_completed_process_name
            FROM process_trolleys pt
            GROUP BY pt.trolley_barcode"""
        )
        process_stats = {r['trolley_barcode']: r for r in (process_stats_rows or [])}

        result = []
        for t in (trolleys or []):
            barcode = t['barcode']
            stats = process_stats.get(barcode, {})

            in_process = bool(stats.get('active_process_barcode'))
            attached_at = t.get('attached_at')

            idle_seconds = None
            if not in_process and t.get('state') == 'FULL' and attached_at:
                idle_seconds = TimeService.calculate_duration(attached_at, now_utc)

            is_idle = bool(idle_seconds is not None and idle_seconds >= 3600)

            if in_process:
                status = 'In Process'
            else:
                # Not in any process = Free
                status = 'Free'

            completed_count = int(stats.get('completed_count') or 0)

            activity_candidates = [
                TimeEngine.parse_datetime(attached_at),
                TimeEngine.parse_datetime(stats.get('last_input_time')),
                TimeEngine.parse_datetime(stats.get('last_output_time')),
            ]
            activity_candidates = [d for d in activity_candidates if d is not None]
            last_activity_utc = max(activity_candidates) if activity_candidates else None

            result.append({
                'trolley_id': barcode,
                'status': status,
                'state': t.get('state', 'EMPTY'),
                'isEmpty': t.get('state') == 'EMPTY',
                'completed_processes': completed_count,
                'last_activity': TimeService.format_for_display(last_activity_utc) if last_activity_utc else None,
                'last_completed_process_name': stats.get('last_completed_process_name')
            })

        return jsonify({'success': True, 'data': result})

    except Exception as e:
        print(f"Trolley info error: {e}")
        import traceback
        traceback.print_exc()
        return jsonify({'success': False, 'message': f'Server error: {str(e)}'}), 500
