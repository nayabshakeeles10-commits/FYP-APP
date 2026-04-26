import sqlite3
import re
import os

def convert_mysql_to_sqlite(mysql_sql):
    # Remove MySQL specific lines
    sqlite_sql = re.sub(r'SET @+.*?;', '', mysql_sql)
    sqlite_sql = re.sub(r'CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci', '', sqlite_sql)
    sqlite_sql = re.sub(r'ENGINE=InnoDB.*?;', ';', sqlite_sql)
    sqlite_sql = re.sub(r'USE trolley_tracking;', '', sqlite_sql)
    sqlite_sql = re.sub(r'DROP DATABASE IF EXISTS trolley_tracking;', '', sqlite_sql)
    sqlite_sql = re.sub(r'CREATE DATABASE trolley_tracking;', '', sqlite_sql)
    
    # ENUM to TEXT
    sqlite_sql = re.sub(r'ENUM\(.*?\)', 'TEXT', sqlite_sql)
    
    # AUTO_INCREMENT
    sqlite_sql = sqlite_sql.replace('AUTO_INCREMENT', 'AUTOINCREMENT')
    
    # ON UPDATE CURRENT_TIMESTAMP - SQLite doesn't support this directly in CREATE TABLE
    # We'll just remove it and handle it in the app or with triggers
    sqlite_sql = re.sub(r'ON UPDATE CURRENT_TIMESTAMP', '', sqlite_sql)
    
    # Remove INDEX (SQLite handles them differently, but simple ones work)
    # Actually, keep simple INDEX idx_name (column) -> CREATE INDEX idx_name ON table(column)
    
    # Fix TIMESTAMP/DATETIME
    sqlite_sql = sqlite_sql.replace('TIMESTAMP NULL', 'DATETIME')
    sqlite_sql = sqlite_sql.replace('TIMESTAMP DEFAULT CURRENT_TIMESTAMP', 'DATETIME DEFAULT CURRENT_TIMESTAMP')
    
    # Remove MySQL-specific comments and delimiters
    sqlite_sql = re.sub(r'DELIMITER \$\$', '', sqlite_sql)
    sqlite_sql = re.sub(r'DELIMITER ;', '', sqlite_sql)
    
    # Remove Stored Procedures (not supported in SQLite)
    sqlite_sql = re.sub(r'CREATE PROCEDURE.*?END\$\$', '', sqlite_sql, flags=re.DOTALL)
    
    # Remove MySQL-specific SELECT at the end
    sqlite_sql = re.sub(r'SELECT .*?;', '', sqlite_sql)

    # Remove trailing commas in CREATE TABLE (MySQL allows them before INDEX, SQLite doesn't)
    # This is tricky with regex, let's just try to remove INDEX definitions from CREATE TABLE
    # and create them separately.
    
    return sqlite_sql

def init_sqlite():
    if os.path.exists('trolley_tracking.db'):
        os.remove('trolley_tracking.db')
        
    with open('database_schema_fixed.sql', 'r') as f:
        mysql_sql = f.read()
        
    sqlite_sql = convert_mysql_to_sqlite(mysql_sql)
    
    # SQLite doesn't allow multiple statements in one execute() unless using executescript()
    # Also, we need to handle some manual fixes.
    
    # Manual fixes for the specific schema
    sqlite_sql = sqlite_sql.replace('INT PRIMARY KEY AUTOINCREMENT', 'INTEGER PRIMARY KEY AUTOINCREMENT')
    
    # Split by semicolon and execute
    conn = sqlite3.connect('trolley_tracking.db')
    cursor = conn.cursor()
    
    # Filter out INDEX lines from CREATE TABLE and handle them separately
    # Actually, executescript might work better if we clean it up enough.
    try:
        # We'll remove INDEX lines from inside CREATE TABLE
        lines = sqlite_sql.split('\n')
        cleaned_lines = []
        for line in lines:
            if 'INDEX' in line and '(' in line and ')' in line and 'CREATE INDEX' not in line:
                continue
            cleaned_lines.append(line)
        
        sqlite_sql = '\n'.join(cleaned_lines)
        
        # Remove trailing commas
        sqlite_sql = re.sub(r',\s*\)', '\n)', sqlite_sql)
        
        cursor.executescript(sqlite_sql)
        
        # Add default admin user
        import bcrypt
        hashed_password = bcrypt.hashpw('admin123'.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')
        cursor.execute("INSERT INTO users (name, role, password, status) VALUES (?, ?, ?, ?)", 
                       ('admin', 'admin', hashed_password, 'active'))
        
        conn.commit()
        print("✅ SQLite database initialized!")
    except Exception as e:
        print(f"❌ SQLite initialization failed: {e}")
        # Print a bit of the SQL to help debug
        # print(sqlite_sql[:500])
    finally:
        conn.close()

if __name__ == '__main__':
    init_sqlite()
