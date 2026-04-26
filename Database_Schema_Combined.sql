-- =====================================================
-- TROLLEY TRACKING SYSTEM - COMBINED DATABASE SCHEMA
-- Includes:
-- 1. Core application schema
-- 2. Helper views and procedure
-- 3. Sample seed data
-- 4. Analytics tables
--
-- Usage:
-- mysql -u root -p < Database_Schema_Combined.sql
-- =====================================================

DROP DATABASE IF EXISTS trolley_tracking;
CREATE DATABASE trolley_tracking CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE trolley_tracking;

-- =====================================================
-- USERS TABLE
-- =====================================================
CREATE TABLE users (
    id INT PRIMARY KEY AUTO_INCREMENT,
    name VARCHAR(255) NOT NULL,
    role ENUM('admin', 'operator') NOT NULL DEFAULT 'operator',
    password VARCHAR(255) NOT NULL,
    status ENUM('active', 'inactive') DEFAULT 'active',
    last_login TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_status (status),
    INDEX idx_role (role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =====================================================
-- TROLLEY BARCODES TABLE
-- =====================================================
CREATE TABLE trolley_barcodes (
    id INT PRIMARY KEY AUTO_INCREMENT,
    barcode VARCHAR(255) UNIQUE NOT NULL,
    state ENUM('EMPTY', 'FULL') DEFAULT 'EMPTY',
    customer_name VARCHAR(255) NULL,
    lot_number VARCHAR(255) NULL,
    design_name VARCHAR(255) NULL,
    design_number VARCHAR(255) NULL,
    grey_width VARCHAR(100) NULL,
    finish_width VARCHAR(100) NULL,
    fabric_quality VARCHAR(255) NULL,
    total_trolley INT NULL,
    meters VARCHAR(100) NULL,
    matching VARCHAR(100) NULL,
    order_receive_date DATE NULL,
    grey_receive_date DATE NULL,
    remarks TEXT NULL,
    pack_instructions TEXT NULL,
    attached_at TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_barcode (barcode),
    INDEX idx_state (state)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =====================================================
-- PROCESS BARCODES TABLE
-- =====================================================
CREATE TABLE process_barcodes (
    id INT PRIMARY KEY AUTO_INCREMENT,
    barcode VARCHAR(255) UNIQUE NOT NULL,
    process_type ENUM('input', 'output') NOT NULL,
    state ENUM('EMPTY', 'IN_PROCESS', 'COMPLETED') DEFAULT 'EMPTY',
    process_name VARCHAR(255) NULL,
    paired_barcode VARCHAR(255) NULL,
    source_trolley_barcode VARCHAR(255) NULL,
    customer_name VARCHAR(255) NULL,
    lot_number VARCHAR(255) NULL,
    design_name VARCHAR(255) NULL,
    design_number VARCHAR(255) NULL,
    grey_width VARCHAR(100) NULL,
    finish_width VARCHAR(100) NULL,
    fabric_quality VARCHAR(255) NULL,
    total_trolley INT NULL,
    meters VARCHAR(100) NULL,
    matching VARCHAR(100) NULL,
    order_receive_date DATE NULL,
    grey_receive_date DATE NULL,
    remarks TEXT NULL,
    pack_instructions TEXT NULL,
    process_start_time TIMESTAMP NULL,
    process_end_time TIMESTAMP NULL,
    attached_at TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_barcode (barcode),
    INDEX idx_process_type (process_type),
    INDEX idx_state (state),
    INDEX idx_paired_barcode (paired_barcode),
    INDEX idx_source_trolley (source_trolley_barcode)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =====================================================
-- PROCESS TROLLEYS TABLE
-- =====================================================
CREATE TABLE process_trolleys (
    id INT PRIMARY KEY AUTO_INCREMENT,
    process_barcode VARCHAR(255) NOT NULL,
    trolley_barcode VARCHAR(255) NOT NULL,
    state ENUM('IN_PROCESS', 'COMPLETED') DEFAULT 'IN_PROCESS',
    input_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    output_time TIMESTAMP NULL,
    customer_name VARCHAR(255) NULL,
    lot_number VARCHAR(255) NULL,
    design_name VARCHAR(255) NULL,
    design_number VARCHAR(255) NULL,
    grey_width VARCHAR(100) NULL,
    finish_width VARCHAR(100) NULL,
    fabric_quality VARCHAR(255) NULL,
    total_trolley INT NULL,
    meters VARCHAR(100) NULL,
    matching VARCHAR(100) NULL,
    order_receive_date DATE NULL,
    grey_receive_date DATE NULL,
    remarks TEXT NULL,
    pack_instructions TEXT NULL,
    INDEX idx_process_barcode (process_barcode),
    INDEX idx_trolley_barcode (trolley_barcode),
    INDEX idx_state (state)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =====================================================
-- TRACKING HISTORY TABLE
-- =====================================================
CREATE TABLE tracking_history (
    id INT PRIMARY KEY AUTO_INCREMENT,
    event_type ENUM('trolley_attached', 'process_input', 'process_output', 'trolley_transferred') NOT NULL,
    process_code VARCHAR(255) NULL,
    process_name VARCHAR(255) NULL,
    input_trolley VARCHAR(255) NULL,
    output_trolley VARCHAR(255) NULL,
    process_input_barcode VARCHAR(255) NULL,
    process_output_barcode VARCHAR(255) NULL,
    customer_name VARCHAR(255),
    lot_number VARCHAR(255),
    design_name VARCHAR(255),
    design_number VARCHAR(255),
    grey_width VARCHAR(100),
    finish_width VARCHAR(100),
    fabric_quality VARCHAR(255),
    total_trolley INT,
    meters VARCHAR(100),
    matching VARCHAR(100),
    order_receive_date DATE,
    grey_receive_date DATE,
    remarks TEXT,
    pack_instructions TEXT,
    trolley_barcode VARCHAR(255),
    process_barcode VARCHAR(255),
    from_barcode VARCHAR(255),
    to_barcode VARCHAR(255),
    process_start_time TIMESTAMP NULL,
    process_end_time TIMESTAMP NULL,
    duration_seconds INT NULL,
    status ENUM('initiated', 'in_progress', 'completed', 'transferred') DEFAULT 'initiated',
    created_by INT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_event_type (event_type),
    INDEX idx_process_code (process_code),
    INDEX idx_input_trolley (input_trolley),
    INDEX idx_output_trolley (output_trolley),
    INDEX idx_process_input (process_input_barcode),
    INDEX idx_process_output (process_output_barcode),
    INDEX idx_trolley_barcode (trolley_barcode),
    INDEX idx_process_barcode (process_barcode),
    INDEX idx_created_at (created_at),
    INDEX idx_status (status),
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =====================================================
-- SETTINGS TABLE
-- =====================================================
CREATE TABLE settings (
    id INT PRIMARY KEY AUTO_INCREMENT,
    setting_key VARCHAR(100) UNIQUE NOT NULL,
    setting_value TEXT,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_setting_key (setting_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =====================================================
-- ANALYTICS TABLES
-- =====================================================
CREATE TABLE analytics (
    id INT PRIMARY KEY AUTO_INCREMENT,
    total_batchers INT DEFAULT 0 COMMENT 'Incremented each time a trolley form is submitted',
    total_barcodes_scanned BIGINT DEFAULT 0 COMMENT 'All-time total barcode look-ups',
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE analytics_daily (
    id INT PRIMARY KEY AUTO_INCREMENT,
    stat_date DATE NOT NULL,
    barcodes_scanned INT DEFAULT 0 COMMENT 'Barcodes scanned on this date',
    batches_processed INT DEFAULT 0 COMMENT 'Batches that completed a process stage on this date',
    forms_filled INT DEFAULT 0 COMMENT 'Trolley forms submitted on this date',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_stat_date (stat_date),
    INDEX idx_stat_date (stat_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE analytics_notes (
    id INT PRIMARY KEY AUTO_INCREMENT,
    note_text TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =====================================================
-- DEFAULT SETTINGS
-- =====================================================
INSERT INTO settings (setting_key, setting_value) VALUES
('company_name', 'TFT Industries'),
('timezone', 'Asia/Karachi'),
('timezone_offset', '+05:00'),
('maintenance_mode', 'false'),
('auto_mirror_enabled', 'true')
ON DUPLICATE KEY UPDATE setting_key = setting_key;

-- =====================================================
-- ANALYTICS SEED
-- =====================================================
INSERT INTO analytics (id, total_batchers, total_barcodes_scanned)
VALUES (1, 0, 0)
ON DUPLICATE KEY UPDATE id = id;

-- =====================================================
-- HELPER VIEWS
-- =====================================================
CREATE VIEW view_active_processes AS
SELECT
    pb.barcode,
    pb.process_name,
    pb.process_type,
    pb.state,
    pb.customer_name,
    pb.lot_number,
    pb.process_start_time,
    TIMESTAMPDIFF(SECOND, pb.process_start_time, NOW()) AS elapsed_seconds
FROM process_barcodes pb
WHERE pb.state = 'IN_PROCESS';

CREATE VIEW view_full_trolleys AS
SELECT
    barcode,
    customer_name,
    lot_number,
    design_name,
    attached_at
FROM trolley_barcodes
WHERE state = 'FULL';

CREATE VIEW view_history_with_duration AS
SELECT
    id,
    event_type,
    process_name,
    input_trolley,
    output_trolley,
    process_start_time,
    process_end_time,
    duration_seconds,
    CONCAT(
        FLOOR(duration_seconds / 3600), 'h ',
        FLOOR((duration_seconds % 3600) / 60), 'm ',
        duration_seconds % 60, 's'
    ) AS duration_formatted,
    status,
    created_at
FROM tracking_history
ORDER BY created_at DESC;

-- =====================================================
-- STORED PROCEDURE
-- =====================================================
DELIMITER $$

CREATE PROCEDURE calculate_duration(
    IN p_start_time TIMESTAMP,
    IN p_end_time TIMESTAMP,
    OUT p_duration INT
)
BEGIN
    IF p_start_time IS NOT NULL AND p_end_time IS NOT NULL THEN
        SET p_duration = TIMESTAMPDIFF(SECOND, p_start_time, p_end_time);
    ELSE
        SET p_duration = NULL;
    END IF;
END$$

DELIMITER ;

-- =====================================================
-- SAMPLE DATA
-- =====================================================
INSERT INTO trolley_barcodes (barcode, state) VALUES
('TR-01', 'EMPTY'),
('TR-02', 'EMPTY'),
('TR-03', 'EMPTY'),
('TR-04', 'EMPTY'),
('TR-05', 'EMPTY'),
('TR-06', 'EMPTY'),
('TR-07', 'EMPTY'),
('TR-08', 'EMPTY'),
('TR-09', 'EMPTY'),
('TR-10', 'EMPTY');

INSERT INTO process_barcodes (barcode, process_type, state, paired_barcode) VALUES
('PR-01-in', 'input', 'EMPTY', 'PR-01-out'),
('PR-01-out', 'output', 'EMPTY', 'PR-01-in'),
('PR-02-in', 'input', 'EMPTY', 'PR-02-out'),
('PR-02-out', 'output', 'EMPTY', 'PR-02-in'),
('PR-03-in', 'input', 'EMPTY', 'PR-03-out'),
('PR-03-out', 'output', 'EMPTY', 'PR-03-in');

-- =====================================================
-- VERIFICATION
-- =====================================================
SELECT
    'Database Created Successfully!' AS message,
    DATABASE() AS database_name,
    @@version AS mysql_version,
    NOW() AS created_at;

SELECT
    'analytics_migration complete' AS status,
    (SELECT COUNT(*) FROM analytics) AS analytics_rows,
    (SELECT COUNT(*) FROM analytics_daily) AS daily_rows,
    (SELECT COUNT(*) FROM analytics_notes) AS notes_rows;
