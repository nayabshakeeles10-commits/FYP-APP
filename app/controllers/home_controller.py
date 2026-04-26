from flask import Blueprint, request, jsonify
from config.database import Database
from datetime import datetime, timedelta, timezone
from core.time_engine import TimeEngine

home_bp = Blueprint('home', __name__)
db = Database()

@home_bp.route('/stats', methods=['GET'])
def get_dashboard_stats():
    """
    Get dashboard statistics for the home page
    Returns: Total forms today, active processes, barcodes scanned, pending actions
    """
    try:
        # Get today's date range (start of day to end of day)
        today_start = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)
        today_end = datetime.now().replace(hour=23, minute=59, second=59, microsecond=999999)
        
        # Get yesterday's date range for comparison
        yesterday_start = (today_start - timedelta(days=1))
        yesterday_end = (today_start - timedelta(microseconds=1))
        
        # 1. Total Forms Today (trolley forms created/attached today, regardless of current state)
        # Count forms that were attached today, even if they're now EMPTY (attached to process)
        forms_today = db.fetch_one(
            """SELECT COUNT(*) as count 
            FROM trolley_barcodes 
            WHERE attached_at IS NOT NULL 
            AND DATE(attached_at) = DATE(NOW())"""
        )
        forms_today_count = forms_today['count'] if forms_today else 0
        
        # Forms yesterday for comparison
        forms_yesterday = db.fetch_one(
            """SELECT COUNT(*) as count 
            FROM trolley_barcodes 
            WHERE attached_at IS NOT NULL 
            AND DATE(attached_at) = DATE(DATE_SUB(NOW(), INTERVAL 1 DAY))"""
        )
        forms_yesterday_count = forms_yesterday['count'] if forms_yesterday else 0
        
        # Calculate percentage change
        if forms_yesterday_count > 0:
            forms_percentage_change = round(((forms_today_count - forms_yesterday_count) / forms_yesterday_count) * 100, 1)
        elif forms_today_count > 0:
            forms_percentage_change = 100.0
        else:
            forms_percentage_change = 0.0
        
        # 2. Active Processes (count only INPUT processes in IN_PROCESS state)
        # Since auto-mirroring sets both input and output to IN_PROCESS, count only inputs
        # This ensures we count each process once, not twice
        active_processes = db.fetch_one(
            """SELECT COUNT(*) as count 
            FROM process_barcodes 
            WHERE state = 'IN_PROCESS' 
            AND process_type = 'input'"""
        )
        active_processes_count = active_processes['count'] if active_processes else 0
        
        # Processes in queue (EMPTY state but have been used before)
        processes_in_queue = db.fetch_one(
            """SELECT COUNT(*) as count 
            FROM process_barcodes 
            WHERE state = 'EMPTY' 
            AND process_start_time IS NOT NULL"""
        )
        processes_in_queue_count = processes_in_queue['count'] if processes_in_queue else 0
        
        # 3. Barcodes Scanned (TOTAL - all time, not just today)
        # Count all trolley barcodes that have been scanned (attached_at IS NOT NULL)
        trolley_scanned_total = db.fetch_one(
            """SELECT COUNT(*) as count 
            FROM trolley_barcodes 
            WHERE attached_at IS NOT NULL"""
        )
        trolley_count = trolley_scanned_total['count'] if trolley_scanned_total else 0
        
        # Count all process barcodes that have been scanned
        process_scanned_total = db.fetch_one(
            """SELECT COUNT(*) as count 
            FROM process_barcodes 
            WHERE attached_at IS NOT NULL"""
        )
        process_count = process_scanned_total['count'] if process_scanned_total else 0
        
        barcodes_scanned_count = trolley_count + process_count
        
        # For comparison, get barcodes scanned today
        trolley_scanned_today = db.fetch_one(
            """SELECT COUNT(*) as count 
            FROM trolley_barcodes 
            WHERE attached_at IS NOT NULL 
            AND DATE(attached_at) = DATE(NOW())"""
        )
        trolley_today_count = trolley_scanned_today['count'] if trolley_scanned_today else 0
        
        process_scanned_today = db.fetch_one(
            """SELECT COUNT(*) as count 
            FROM process_barcodes 
            WHERE attached_at IS NOT NULL 
            AND DATE(attached_at) = DATE(NOW())"""
        )
        process_today_count = process_scanned_today['count'] if process_scanned_today else 0
        
        barcodes_today_count = trolley_today_count + process_today_count
        
        # Calculate percentage change (comparing today vs total average)
        # This is a simplified metric - showing today's activity vs overall
        if barcodes_scanned_count > 0:
            # Calculate a rough daily average (assuming system has been running for some days)
            # For now, just show today's count
            barcodes_percentage_change = 0.0  # No percentage for total count
        else:
            barcodes_percentage_change = 0.0
        
        # 4. Pending Actions (same as active processes - count only input processes)
        pending_actions = active_processes_count
        
        # Completed actions today
        completed_today = db.fetch_one(
            """SELECT COUNT(*) as count 
            FROM tracking_history 
            WHERE event_type = 'process_output' 
            AND DATE(created_at) = DATE(NOW())"""
        )
        completed_count = completed_today['count'] if completed_today else 0
        
        return jsonify({
            'success': True,
            'stats': {
                'totalFormsToday': forms_today_count,
                'formsPercentageChange': forms_percentage_change,
                'activeProcesses': active_processes_count,
                'processesInQueue': processes_in_queue_count,
                'barcodesScanned': barcodes_scanned_count,
                'barcodesPercentageChange': barcodes_percentage_change,
                'pendingActions': pending_actions,
                'completedActions': completed_count
            }
        })
    except Exception as e:
        print(f"Dashboard stats error: {str(e)}")
        import traceback
        traceback.print_exc()
        return jsonify({'success': False, 'message': f'Server error: {str(e)}'}), 500

@home_bp.route('/recent-activity', methods=['GET'])
def get_recent_activity():
    """
    Get recent activity from tracking_history
    Returns: Last 4-5 recent activities
    """
    try:
        limit = int(request.args.get('limit', 4))
        
        recent_activities = db.fetch_all(
            """SELECT 
                id, event_type, process_code, process_name,
                input_trolley, output_trolley,
                trolley_barcode, process_barcode,
                customer_name, lot_number, design_name,
                created_at,
                CASE 
                    WHEN event_type = 'trolley_attached' THEN 'New trolley form created'
                    WHEN event_type = 'process_input' THEN 'Process started'
                    WHEN event_type = 'process_output' THEN 'Process completed'
                    WHEN event_type = 'trolley_transferred' THEN 'Trolley transferred'
                    ELSE 'Activity recorded'
                END as activity_title,
                CASE 
                    WHEN event_type = 'trolley_attached' THEN CONCAT('Form #', trolley_barcode)
                    WHEN event_type = 'process_input' THEN CONCAT('Process ', process_code, ' started')
                    WHEN event_type = 'process_output' THEN CONCAT('Process ', process_code, ' completed')
                    WHEN event_type = 'trolley_transferred' THEN CONCAT('Trolley ', input_trolley, ' → ', output_trolley)
                    ELSE 'Activity'
                END as activity_description
            FROM tracking_history 
            ORDER BY created_at DESC 
            LIMIT %s""",
            (limit,)
        )
        
        # Format timestamps to relative time using TimeEngine
        formatted_activities = []
        now_utc = TimeEngine.utc_now()  # Get current UTC time
        
        for activity in recent_activities:
            created_at = activity['created_at']
            
            # Parse datetime using TimeEngine (handles UTC properly)
            created_at_utc = TimeEngine.parse_datetime(created_at)
            
            if created_at_utc is None:
                # Fallback parsing for MySQL datetime strings
                if isinstance(created_at, str):
                    try:
                        # MySQL returns naive datetime, assume it's UTC
                        created_at_utc = datetime.strptime(created_at.split('.')[0], '%Y-%m-%d %H:%M:%S')
                        created_at_utc = created_at_utc.replace(tzinfo=timezone.utc)
                    except:
                        created_at_utc = now_utc
                else:
                    created_at_utc = now_utc
            
            # Calculate time difference in UTC
            time_diff = now_utc - created_at_utc
            total_seconds = time_diff.total_seconds()
            
            # Format relative time
            if total_seconds < 0:
                time_ago = "Just now"
            elif total_seconds < 60:
                time_ago = f"{int(total_seconds)} sec ago"
            elif total_seconds < 3600:
                minutes = int(total_seconds / 60)
                time_ago = f"{minutes} min ago"
            elif total_seconds < 86400:
                hours = int(total_seconds / 3600)
                time_ago = f"{hours} hour{'s' if hours > 1 else ''} ago"
            else:
                days = int(total_seconds / 86400)
                time_ago = f"{days} day{'s' if days > 1 else ''} ago"
            
            activity['time_ago'] = time_ago
            formatted_activities.append(activity)
        
        return jsonify({
            'success': True,
            'data': formatted_activities
        })
    except Exception as e:
        print(f"Recent activity error: {str(e)}")
        import traceback
        traceback.print_exc()
        return jsonify({'success': False, 'message': f'Server error: {str(e)}'}), 500
