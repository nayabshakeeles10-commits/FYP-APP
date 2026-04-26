-- =====================================================
-- ANALYTICS TABLES MIGRATION
-- Run this ONCE against your trolley_tracking database
-- mysql -u root -p trolley_tracking < analytics_migration.sql OR 
-- Get-Content .\analytics_migration.sql | & "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p
-- =====================================================

USE trolley_tracking;

-- ─────────────────────────────────────────────────────
-- 1. analytics  (singleton row, id = 1 always)
--    Stores cumulative all-time counters
-- ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS analytics (
    id                      INT PRIMARY KEY AUTO_INCREMENT,
    total_batchers          INT     DEFAULT 0   COMMENT 'Incremented each time a trolley form is submitted',
    total_barcodes_scanned  BIGINT  DEFAULT 0   COMMENT 'All-time total barcode look-ups',
    updated_at              TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Guarantee the singleton row exists
INSERT IGNORE INTO analytics (id, total_batchers, total_barcodes_scanned)
VALUES (1, 0, 0);


-- ─────────────────────────────────────────────────────
-- 2. analytics_daily  (one row per calendar day)
--    Stores per-day breakdowns shown in the throughput chart
-- ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS analytics_daily (
    id                  INT PRIMARY KEY AUTO_INCREMENT,
    stat_date           DATE    NOT NULL,
    barcodes_scanned    INT     DEFAULT 0   COMMENT 'Barcodes scanned on this date',
    batches_processed   INT     DEFAULT 0   COMMENT 'Batches that completed a process stage on this date',
    forms_filled        INT     DEFAULT 0   COMMENT 'Trolley forms submitted on this date',
    created_at          TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_stat_date (stat_date),
    INDEX idx_stat_date (stat_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;


-- ─────────────────────────────────────────────────────
-- 3. analytics_notes  (append-only log of operator notes)
-- ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS analytics_notes (
    id          INT PRIMARY KEY AUTO_INCREMENT,
    note_text   TEXT        NOT NULL,
    created_at  TIMESTAMP   DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;


-- Verify
SELECT 'analytics_migration complete' AS status,
       (SELECT COUNT(*) FROM analytics)       AS analytics_rows,
       (SELECT COUNT(*) FROM analytics_daily) AS daily_rows,
       (SELECT COUNT(*) FROM analytics_notes) AS notes_rows;
