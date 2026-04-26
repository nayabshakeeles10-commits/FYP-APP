from app.utils.analytics_utils import increment_batch_processed
from flask import Blueprint, request, jsonify
from config.database import Database
from core.time_engine import TimeService

process_bp = Blueprint('process', __name__)
db = Database()


def resolve_process_name(process_barcode=None, process_code=None, fallback=None):
    """Resolve the most reliable process name without hardcoding process mappings."""
    if process_barcode:
        process = db.fetch_one(
            "SELECT process_name FROM process_barcodes WHERE barcode = %s",
            (process_barcode,)
        )
        if process and process.get('process_name'):
            return process['process_name']

    if process_code:
        process = db.fetch_one(
            "SELECT process_name FROM process_barcodes WHERE barcode LIKE %s AND process_name IS NOT NULL LIMIT 1",
            (f"{process_code}%",)
        )
        if process and process.get('process_name'):
            return process['process_name']

    if fallback and str(fallback).strip() and fallback != 'Unknown Process':
        return fallback

    return 'Unknown Process'

# ============================================================================
# WORKFLOW ENGINE - STATE MACHINE WITH TIME ENGINE
# ============================================================================

class WorkflowEngine:
    """
    Proper workflow engine with centralized time management
    
    Time Rules:
    - ALL timestamps come from TimeService
    - Storage: UTC (database)
    - Display: Pakistan time (UI)
    - NO SQL time functions
    - NO JavaScript time generation
    """
    
    @staticmethod
    def transfer_trolley_to_process(trolley_barcode, process_barcode, process_name):
        """
        FLOW STAGE 1: Carrier → Processor (Unfolding)
        TR-01(FULL) → PR-01-in(EMPTY or IN_PROCESS with < 4 trolleys)
        """
        # Validate trolley state
        trolley = db.fetch_one(
            "SELECT * FROM trolley_barcodes WHERE barcode = %s AND state = 'FULL'",
            (trolley_barcode,)
        )

        if not trolley:
            return {
                'success': False,
                'message': 'Trolley must be FULL with data before connecting to process',
                'error_type': 'CARRIER_EMPTY'
            }

        # Validate process state
        process_input = db.fetch_one(
            "SELECT * FROM process_barcodes WHERE barcode = %s AND process_type = 'input'",
            (process_barcode,)
        )

        if not process_input:
            return {
                'success': False,
                'message': 'Process input barcode not found',
                'error_type': 'PROCESSOR_NOT_FOUND'
            }

        # Check current trolley count for this process
        current_trolleys = db.fetch_all(
            "SELECT COUNT(*) as count FROM process_trolleys WHERE process_barcode = %s AND state = 'IN_PROCESS'",
            (process_barcode,)
        )
        trolley_count = current_trolleys[0]['count'] if current_trolleys else 0

        if trolley_count >= 4:
            return {
                'success': False,
                'message': 'Process is already full (max 4 trolleys).',
                'error_type': 'PROCESSOR_FULL'
            }

        # Extract trolley data (payload)
        payload = {
            'customer_name': trolley['customer_name'],
            'lot_number': trolley['lot_number'],
            'design_name': trolley['design_name'],
            'design_number': trolley['design_number'],
            'grey_width': trolley['grey_width'],
            'finish_width': trolley['finish_width'],
            'fabric_quality': trolley['fabric_quality'],
            'total_trolley': trolley['total_trolley'],
            'meters': trolley['meters'],
            'matching': trolley['matching'],
            'order_receive_date': trolley['order_receive_date'],
            'grey_receive_date': trolley['grey_receive_date'],
            'remarks': trolley['remarks'],
            'pack_instructions': trolley['pack_instructions']
        }

        # Get paired output barcode
        paired_output = process_input.get('paired_barcode')
        process_code = process_barcode.rsplit('-', 1)[0] if '-' in process_barcode else process_barcode
        process_name = resolve_process_name(process_barcode=process_barcode, process_code=process_code, fallback=process_name)
        # ⭐ TIME ENGINE: Get current timestamp from TimeService
        current_time = TimeService.get_db_timestamp()

        # Build transaction
        operations = []

        # 1. Add to process_trolleys (The primary store for multi-trolley)
        operations.append((
            """INSERT INTO process_trolleys
            (process_barcode, trolley_barcode, state, input_time,
             customer_name, lot_number, design_name, design_number, grey_width,
             finish_width, fabric_quality, total_trolley, meters, matching,
             order_receive_date, grey_receive_date, remarks, pack_instructions)
            VALUES (%s, %s, 'IN_PROCESS', %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
            (process_barcode, trolley_barcode, current_time,
             payload['customer_name'], payload['lot_number'], payload['design_name'], payload['design_number'],
             payload['grey_width'], payload['finish_width'], payload['fabric_quality'], payload['total_trolley'],
             payload['meters'], payload['matching'], payload['order_receive_date'], payload['grey_receive_date'],
             payload['remarks'], payload['pack_instructions'])
        ))

        # 2. Update process_barcodes state (Main process status)
        operations.append((
            """UPDATE process_barcodes SET
            state = 'IN_PROCESS',
            process_name = %s,
            process_start_time = COALESCE(process_start_time, %s),
            attached_at = %s
            WHERE barcode = %s""",
            (process_name, current_time, current_time, process_barcode)
        ))

        if paired_output:
            operations.append((
                """UPDATE process_barcodes SET
                state = 'IN_PROCESS',
                process_name = %s,
                process_start_time = COALESCE(process_start_time, %s),
                attached_at = %s
                WHERE barcode = %s""",
                (process_name, current_time, current_time, paired_output)
            ))

        # 3. Reset trolley (Make it available)
        operations.append((
            """UPDATE trolley_barcodes SET
            state = 'EMPTY',
            customer_name = NULL, lot_number = NULL, design_name = NULL,
            design_number = NULL, grey_width = NULL, finish_width = NULL, fabric_quality = NULL,
            total_trolley = NULL, meters = NULL, matching = NULL, order_receive_date = NULL,
            grey_receive_date = NULL, remarks = NULL, pack_instructions = NULL, attached_at = NULL
            WHERE barcode = %s""",
            (trolley_barcode,)
        ))

        # 4. Record history (Unfolded fabric)
        operations.append((
            """INSERT INTO tracking_history
            (event_type, process_code, process_name, input_trolley,
             process_input_barcode, process_output_barcode,
             customer_name, lot_number, design_name, design_number, grey_width,
             finish_width, fabric_quality, total_trolley, meters, matching, order_receive_date,
             grey_receive_date, remarks, pack_instructions,
             trolley_barcode, process_barcode, from_barcode, to_barcode,
             process_start_time, status, created_at)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'in_progress', %s)""",
            ('process_input', process_code, process_name, trolley_barcode,
             process_barcode, paired_output,
             payload['customer_name'], payload['lot_number'], payload['design_name'], payload['design_number'],
             payload['grey_width'], payload['finish_width'], payload['fabric_quality'], payload['total_trolley'],
             payload['meters'], payload['matching'], payload['order_receive_date'], payload['grey_receive_date'],
             payload['remarks'], payload['pack_instructions'],
             trolley_barcode, process_barcode, trolley_barcode, process_barcode,
             current_time, current_time)
        ))

        try:
            db.execute_transaction(operations)
            return {
                'success': True,
                'message': f'Trolley {trolley_barcode} connected (Unfolding)',
                'data': {
                    'trolley': trolley_barcode,
                    'process': process_barcode,
                    'fabric_status': 'Unfolded',
                    'timestamp': TimeService.format_for_display(current_time)
                }
            }
        except Exception as e:
            return {'success': False, 'message': f'Transaction failed: {str(e)}'}

    @staticmethod
    def transfer_process_to_trolley(output_barcode, trolley_barcode, lot_number_override=None, total_length_override=None):
        """
        FLOW STAGE 2: Processor → Carrier (Folding)
        Earliest connected trolley transferred first (FIFO)
        """

        # 1. Find the input barcode paired with this output
        process_output = db.fetch_one(
            "SELECT * FROM process_barcodes WHERE barcode = %s AND process_type = 'output'",
            (output_barcode,)
        )

        if not process_output:
            return {'success': False, 'message': 'Process output barcode not found'}

        input_barcode = process_output.get('paired_barcode')
        process_code = output_barcode.rsplit('-', 1)[0] if '-' in output_barcode else output_barcode
        process_name = resolve_process_name(process_barcode=output_barcode, process_code=process_code, fallback=process_output.get('process_name'))

        # 2. Get earliest in-process trolley (FIFO)
        target_trolley = db.fetch_one(
            """SELECT * FROM process_trolleys
            WHERE process_barcode = %s AND state = 'IN_PROCESS'
            ORDER BY input_time ASC LIMIT 1""",
            (input_barcode,)
        )

        if not target_trolley:
            return {'success': False, 'message': 'No trolleys in-process for this machine'}

        # ⭐ TIME ENGINE: Get current timestamp
        current_time = TimeService.get_db_timestamp()
        start_time = target_trolley['input_time']
        duration_seconds = TimeService.calculate_duration(start_time, current_time)

        # Check if target trolley exists
        existing_trolley = db.fetch_one(
            "SELECT * FROM trolley_barcodes WHERE barcode = %s",
            (trolley_barcode,)
        )

        payload_fields = [
            'customer_name',
            'lot_number',
            'design_name',
            'design_number',
            'grey_width',
            'finish_width',
            'fabric_quality',
            'total_trolley',
            'meters',
            'matching',
            'order_receive_date',
            'grey_receive_date',
            'remarks',
            'pack_instructions'
        ]

        def has_value(value):
            return value is not None and (not isinstance(value, str) or value.strip() != '')

        def clean_optional(value):
            if value is None:
                return None
            if isinstance(value, str):
                value = value.strip()
                return value if value != '' else None
            return value

        merged_payload = {}
        for field in payload_fields:
            source_value = target_trolley.get(field)
            existing_value = existing_trolley.get(field) if existing_trolley else None
            merged_payload[field] = existing_value if has_value(existing_value) else source_value

        cleaned_lot_number = clean_optional(lot_number_override)
        cleaned_total_length = clean_optional(total_length_override)

        if cleaned_lot_number is not None:
            merged_payload['lot_number'] = cleaned_lot_number
        if cleaned_total_length is not None:
            merged_payload['finish_width'] = cleaned_total_length

        operations = []

        # 1. Update trolley with folded data, filling any empty destination fields
        if existing_trolley:
            operations.append((
                """UPDATE trolley_barcodes SET
                state = 'FULL',
                customer_name = %s, lot_number = %s, design_name = %s, design_number = %s,
                grey_width = %s, finish_width = %s, fabric_quality = %s, total_trolley = %s,
                meters = %s, matching = %s, order_receive_date = %s, grey_receive_date = %s,
                remarks = %s, pack_instructions = %s, attached_at = %s
                WHERE barcode = %s""",
                (merged_payload['customer_name'], merged_payload['lot_number'], merged_payload['design_name'],
                 merged_payload['design_number'], merged_payload['grey_width'], merged_payload['finish_width'],
                 merged_payload['fabric_quality'], merged_payload['total_trolley'], merged_payload['meters'],
                 merged_payload['matching'], merged_payload['order_receive_date'], merged_payload['grey_receive_date'],
                 merged_payload['remarks'], merged_payload['pack_instructions'], current_time, trolley_barcode)
            ))
        else:
            operations.append((
                """INSERT INTO trolley_barcodes
                (barcode, state, customer_name, lot_number, design_name, design_number, grey_width,
                 finish_width, fabric_quality, total_trolley, meters, matching, order_receive_date,
                 grey_receive_date, remarks, pack_instructions, attached_at, created_at)
                VALUES (%s, 'FULL', %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
                (trolley_barcode, merged_payload['customer_name'], merged_payload['lot_number'],
                 merged_payload['design_name'], merged_payload['design_number'], merged_payload['grey_width'],
                 merged_payload['finish_width'], merged_payload['fabric_quality'], merged_payload['total_trolley'],
                 merged_payload['meters'], merged_payload['matching'], merged_payload['order_receive_date'],
                 merged_payload['grey_receive_date'], merged_payload['remarks'], merged_payload['pack_instructions'],
                 current_time, current_time)
            ))

        # 2. Mark this specific trolley as completed
        operations.append((
            "UPDATE process_trolleys SET state = 'COMPLETED', output_time = %s WHERE id = %s",
            (current_time, target_trolley['id'])
        ))

        # 3. If no more trolleys are in-process, mark process as empty
        # This is a bit complex in a transaction, but we can do it with a subquery or check after
        # For simplicity, we'll keep process_barcodes state updated based on count
        remaining = db.fetch_all(
            "SELECT COUNT(*) as count FROM process_trolleys WHERE process_barcode = %s AND state = 'IN_PROCESS' AND id != %s",
            (input_barcode, target_trolley['id'])
        )
        if not remaining or remaining[0]['count'] == 0:
            operations.append((
                """UPDATE process_barcodes SET state = 'EMPTY',
                process_start_time = NULL, process_end_time = %s, attached_at = NULL
                WHERE barcode IN (%s, %s)""",
                (current_time, input_barcode, output_barcode)
            ))

        # 4. Record history (Folded fabric)
        operations.append((
            """INSERT INTO tracking_history
            (event_type, process_code, process_name, input_trolley, output_trolley,
             process_input_barcode, process_output_barcode,
             customer_name, lot_number, design_name, design_number, grey_width,
             finish_width, fabric_quality, total_trolley, meters, matching, order_receive_date,
             grey_receive_date, remarks, pack_instructions,
             process_barcode, trolley_barcode, from_barcode, to_barcode,
             process_start_time, process_end_time, duration_seconds, status, created_at)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'completed', %s)""",
            ('process_output', process_code, process_name,
             target_trolley['trolley_barcode'], trolley_barcode, input_barcode, output_barcode,
             merged_payload['customer_name'], merged_payload['lot_number'], merged_payload['design_name'],
             merged_payload['design_number'], merged_payload['grey_width'], merged_payload['finish_width'],
             merged_payload['fabric_quality'], merged_payload['total_trolley'], merged_payload['meters'],
             merged_payload['matching'], merged_payload['order_receive_date'], merged_payload['grey_receive_date'],
             merged_payload['remarks'], merged_payload['pack_instructions'],
             output_barcode, trolley_barcode, output_barcode, trolley_barcode,
             start_time, current_time, duration_seconds, current_time)
        ))

        try:
            db.execute_transaction(operations)
            
            # ✅ Increment batch processed counter after successful process output
            increment_batch_processed()
            
            return {
                'success': True,
                'message': f'Trolley {trolley_barcode} received (Folded)',
                'data': {
                    'original_trolley': target_trolley['trolley_barcode'],
                    'new_trolley': trolley_barcode,
                    'fabric_status': 'Folded',
                    'duration_seconds': duration_seconds
                }
            }
        except Exception as e:
            return {'success': False, 'message': f'Transaction failed: {str(e)}'}


# ============================================================================
# API ENDPOINTS
# ============================================================================

@process_bp.route('/input', methods=['POST'])
def process_input():
    """API: Carrier → Processor flow"""
    try:
        data = request.get_json()
        trolley_barcode = data.get('trolleyBarcode')
        process_barcode = data.get('processBarcode')
        process_name = data.get('processName', 'Unknown Process')
        
        if not all([trolley_barcode, process_barcode]):
            return jsonify({'success': False, 'message': 'Trolley and process barcodes required'}), 400
        
        result = WorkflowEngine.transfer_trolley_to_process(
            trolley_barcode, 
            process_barcode, 
            process_name
        )
        
        if result['success']:
            return jsonify(result), 200
        else:
            return jsonify(result), 400
            
    except Exception as e:
        print(f"Process input error: {str(e)}")
        import traceback
        traceback.print_exc()
        return jsonify({
            'success': False, 
            'message': f'Server error: {str(e)}',
            'error_type': 'SERVER_ERROR'
        }), 500


@process_bp.route('/output', methods=['POST'])
def process_output():
    """API: Processor → Carrier flow"""
    try:
        data = request.get_json()
        output_barcode = data.get('outputBarcode')
        trolley_barcode = data.get('trolleyBarcode')
        lot_number = data.get('lotNumber')
        total_length = data.get('totalLength')
        
        if not all([output_barcode, trolley_barcode]):
            return jsonify({'success': False, 'message': 'Output and trolley barcodes required'}), 400
        
        result = WorkflowEngine.transfer_process_to_trolley(
            output_barcode,
            trolley_barcode,
            lot_number_override=lot_number,
            total_length_override=total_length
        )
        
        if result['success']:
            return jsonify(result), 200
        else:
            return jsonify(result), 400
            
    except Exception as e:
        print(f"Process output error: {str(e)}")
        import traceback
        traceback.print_exc()
        return jsonify({
            'success': False,
            'message': f'Server error: {str(e)}',
            'error_type': 'SERVER_ERROR'
        }), 500


@process_bp.route('/check/<barcode>', methods=['GET'])
def check_process(barcode):
    """API: Get process barcode state and type"""
    try:
        process = db.fetch_one(
            "SELECT * FROM process_barcodes WHERE barcode = %s",
            (barcode,)
        )

        if process:
            return jsonify({
                'success': True,
                'exists': True,
                'data': process,
                'state': process['state'],
                'processType': process['process_type'],
                'pairedBarcode': process['paired_barcode']
            })
        else:
            return jsonify({
                'success': True,
                'exists': False,
                'state': 'NOT_FOUND'
            })
    except Exception as e:
        print(f"Check process error: {e}")
        import traceback
        traceback.print_exc()
        return jsonify({'success': False, 'message': f'Server error: {str(e)}'}), 500


@process_bp.route('/active', methods=['GET'])
def get_active_processes():
    """API: Get all processes with their trolleys"""
    try:
        # Get all processes, including inactive/empty ones
        processes = db.fetch_all(
            """SELECT * FROM process_barcodes
            ORDER BY barcode ASC"""
        )

        result = []
        for process in processes:
            input_barcode = process['barcode'] if process['process_type'] == 'input' else process.get('paired_barcode')

            # Get trolleys for this process
            trolleys = db.fetch_all(
                "SELECT * FROM process_trolleys WHERE process_barcode = %s ORDER BY input_time ASC",
                (input_barcode,)
            )

            result.append({
                'barcode': process['barcode'],
                'process_name': process['process_name'],
                'process_type': process['process_type'],
                'state': process['state'],
                'attached_at': TimeService.format_for_display(process['attached_at']) if process['attached_at'] else None,
                'start_time': TimeService.format_for_display(process['process_start_time']) if process['process_start_time'] else None,
                'end_time': TimeService.format_for_display(process['process_end_time']) if process['process_end_time'] else None,
                'trolleys': [{
                    'trolley_barcode': t['trolley_barcode'],
                    'state': t['state'],
                    'input_time': TimeService.format_for_display(t['input_time']) if t['input_time'] else None,
                    'output_time': TimeService.format_for_display(t['output_time']) if t['output_time'] else None
                } for t in trolleys]
            })

        return jsonify({
            'success': True,
            'data': result
        })
    except Exception as e:
        print(f"Get active processes error: {str(e)}")
        import traceback
        traceback.print_exc()
        return jsonify({'success': False, 'message': f'Server error: {str(e)}'}), 500


@process_bp.route('/completed-on-trolleys', methods=['GET'])
def get_completed_on_trolleys():
    """API: Get processes completed on trolleys with completion details"""
    try:
        history_rows = db.fetch_all(
            """SELECT
                v.id,
                v.event_type,
                COALESCE(pb.process_name, v.process_name) AS process_name,
                v.input_trolley,
                v.output_trolley,
                th.process_barcode,
                th.process_input_barcode,
                th.process_output_barcode,
                v.process_start_time,
                v.process_end_time,
                v.duration_seconds,
                v.duration_formatted,
                v.status,
                v.created_at
            FROM view_history_with_duration v
            LEFT JOIN tracking_history th ON th.id = v.id
            LEFT JOIN process_barcodes pb
                ON pb.barcode = COALESCE(th.process_output_barcode, th.process_input_barcode, th.process_barcode)
            WHERE v.event_type IN ('process_input', 'process_output')
            ORDER BY v.created_at DESC
            LIMIT 100"""
        )

        def format_hms(duration_seconds):
            if duration_seconds is None:
                return '-'
            total_seconds = int(duration_seconds)
            hours = total_seconds // 3600
            minutes = (total_seconds % 3600) // 60
            seconds = total_seconds % 60
            return f"{hours:02}:{minutes:02}:{seconds:02}"

        result = []
        in_progress_count = 0
        completed_count = 0

        for item in (history_rows or []):
            status = item['status'] or '-'
            if status == 'completed':
                completed_count += 1
            elif status == 'in_progress':
                in_progress_count += 1

            history_process_code = None
            if item.get('process_output_barcode'):
                history_process_code = item['process_output_barcode'].rsplit('-', 1)[0] if '-' in item['process_output_barcode'] else item['process_output_barcode']
            elif item.get('process_input_barcode'):
                history_process_code = item['process_input_barcode'].rsplit('-', 1)[0] if '-' in item['process_input_barcode'] else item['process_input_barcode']
            elif item.get('process_barcode'):
                history_process_code = item['process_barcode'].rsplit('-', 1)[0] if '-' in item['process_barcode'] else item['process_barcode']

            resolved_name = resolve_process_name(
                process_barcode=item.get('process_output_barcode') or item.get('process_input_barcode') or item.get('process_barcode'),
                process_code=history_process_code,
                fallback=item.get('process_name')
            )

            result.append({
                'id': item['id'],
                'event_type': item['event_type'] or '-',
                'process_name': resolved_name or '-',
                'input_trolley': item['input_trolley'] or '-',
                'output_trolley': item['output_trolley'],
                'process_start_time': TimeService.format_for_display(item['process_start_time']) if item['process_start_time'] else None,
                'process_end_time': TimeService.format_for_display(item['process_end_time']) if item['process_end_time'] else None,
                'duration': format_hms(item['duration_seconds']),
                'status': status
            })

        return jsonify({
            'success': True,
            'data': result,
            'stats': {
                'completed': completed_count,
                'in_progress': in_progress_count
            }
        })
    except Exception as e:
        print(f"Get completed on trolleys error: {str(e)}")
        import traceback
        traceback.print_exc()
        return jsonify({'success': False, 'message': f'Server error: {str(e)}'}), 500


@process_bp.route('/transfer', methods=['POST'])
def transfer_to_trolley():
    """Legacy endpoint - redirects to /output"""
    return process_output()
