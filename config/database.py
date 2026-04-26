import mysql.connector
from mysql.connector import Error
import sqlite3
import os
import re
from dotenv import load_dotenv
from contextlib import contextmanager
from datetime import datetime, timezone
import bcrypt

load_dotenv()

class Database:
    def __init__(self):
        self.host = os.getenv('DB_HOST', 'localhost')
        self.user = os.getenv('DB_USER', 'root')
        self.password = os.getenv('DB_PASSWORD', '')
        self.database = os.getenv('DB_NAME', 'trolley_tracking')
        self.port = int(os.getenv('DB_PORT', 3306))
        self.use_sqlite = False
        self.sqlite_path = 'trolley_tracking.db'
        
        # Test MySQL connection
        try:
            conn = mysql.connector.connect(
                host=self.host,
                user=self.user,
                password=self.password,
                database=self.database,
                port=self.port,
                connect_timeout=2
            )
            if conn.is_connected():
                conn.close()
                print("✅ Using MySQL database")
            else:
                self.use_sqlite = True
        except Exception:
            self.use_sqlite = True
            
        if self.use_sqlite:
            print("⚠️ MySQL connection failed. Falling back to SQLite.")
            self._init_sqlite()

    def _init_sqlite(self):
        """Initialize SQLite database if it doesn't exist"""
        if not os.path.exists(self.sqlite_path):
            print("Initializing SQLite database...")
            conn = sqlite3.connect(self.sqlite_path)
            cursor = conn.cursor()
            
            # Read schema and convert to SQLite
            try:
                schema_path = 'database_schema_fixed.sql'
                if os.path.exists(schema_path):
                    with open(schema_path, 'r') as f:
                        mysql_sql = f.read()
                    
                    # Basic conversion
                    sqlite_sql = mysql_sql
                    sqlite_sql = re.sub(r'SET @+.*?;', '', sqlite_sql)
                    sqlite_sql = re.sub(r'CHARACTER SET.*?;', ';', sqlite_sql)
                    sqlite_sql = re.sub(r'ENGINE=InnoDB.*?;', ';', sqlite_sql)
                    sqlite_sql = re.sub(r'USE .*?;', '', sqlite_sql)
                    sqlite_sql = re.sub(r'DROP DATABASE.*?;', '', sqlite_sql)
                    sqlite_sql = re.sub(r'CREATE DATABASE.*?;', '', sqlite_sql)
                    sqlite_sql = re.sub(r'ENUM\(.*?\)', 'TEXT', sqlite_sql)
                    sqlite_sql = sqlite_sql.replace('AUTO_INCREMENT', 'AUTOINCREMENT')
                    sqlite_sql = sqlite_sql.replace('INT PRIMARY KEY AUTOINCREMENT', 'INTEGER PRIMARY KEY AUTOINCREMENT')
                    sqlite_sql = re.sub(r'ON UPDATE CURRENT_TIMESTAMP', '', sqlite_sql)
                    sqlite_sql = sqlite_sql.replace('TIMESTAMP NULL', 'DATETIME')
                    sqlite_sql = sqlite_sql.replace('TIMESTAMP DEFAULT CURRENT_TIMESTAMP', 'DATETIME DEFAULT CURRENT_TIMESTAMP')
                    sqlite_sql = re.sub(r'DELIMITER \$\$', '', sqlite_sql)
                    sqlite_sql = re.sub(r'DELIMITER ;', '', sqlite_sql)
                    sqlite_sql = re.sub(r'CREATE PROCEDURE.*?END\$\$', '', sqlite_sql, flags=re.DOTALL)
                    sqlite_sql = re.sub(r'CREATE VIEW.*?AS', 'CREATE VIEW IF NOT EXISTS', sqlite_sql) # Simplified
                    
                    # Remove MySQL-specific INDEX definitions from inside CREATE TABLE
                    lines = sqlite_sql.split('\n')
                    cleaned_lines = []
                    for line in lines:
                        if 'INDEX' in line and '(' in line and ')' in line and 'CREATE INDEX' not in line:
                            continue
                        cleaned_lines.append(line)
                    sqlite_sql = '\n'.join(cleaned_lines)
                    sqlite_sql = re.sub(r',\s*\)', '\n)', sqlite_sql)
                    
                    # Split and execute
                    for statement in sqlite_sql.split(';'):
                        if statement.strip():
                            try:
                                cursor.execute(statement)
                            except Exception as e:
                                pass # Some statements might fail due to conversion issues
                    
                    # Add default admin
                    hashed_password = bcrypt.hashpw('admin123'.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')
                    cursor.execute("INSERT OR IGNORE INTO users (name, role, password, status) VALUES (?, ?, ?, ?)", 
                                   ('admin', 'admin', hashed_password, 'active'))
                    
                    conn.commit()
                    print("✅ SQLite database initialized!")
            except Exception as e:
                print(f"❌ SQLite initialization failed: {e}")
            finally:
                conn.close()

    def connect(self):
        """Establish database connection"""
        if self.use_sqlite:
            conn = sqlite3.connect(self.sqlite_path)
            conn.row_factory = self._dict_factory
            return conn
        
        try:
            return mysql.connector.connect(
                host=self.host,
                user=self.user,
                password=self.password,
                database=self.database,
                port=self.port,
                time_zone='+05:00',
                autocommit=False
            )
        except Error as e:
            print(f"Error connecting to MySQL: {e}")
            return None

    def _dict_factory(self, cursor, row):
        d = {}
        for idx, col in enumerate(cursor.description):
            d[col[0]] = row[idx]
        return d

    def _prepare_query(self, query):
        if not self.use_sqlite:
            return query
        
        # Translate MySQL to SQLite
        new_query = query.replace('%s', '?')
        new_query = new_query.replace('NOW()', "datetime('now', 'localtime')")
        
        # Handle DATE() function - extract date part from datetime
        # DATE(NOW()) -> date('now', 'localtime')
        new_query = re.sub(r'DATE\(NOW\(\)\)', "date('now', 'localtime')", new_query)
        
        # Handle DATE_SUB(NOW(), INTERVAL 1 DAY) -> date('now', 'localtime', '-1 day')
        new_query = re.sub(r'DATE\(DATE_SUB\(NOW\(\),\s*INTERVAL\s*1\s*DAY\)\)', 
                           "date('now', 'localtime', '-1 day')", new_query)
        
        # Handle DATE(column) for timestamp columns - convert UTC to local time (Pakistan = +5 hours)
        # DATE(attached_at) -> date(datetime(attached_at), '+5 hours', 'localtime')
        # This ensures UTC timestamps are properly converted to local date
        new_query = re.sub(r'DATE\((\w+)\)', r"date(datetime(\1), '+5 hours', 'localtime')", new_query)
        
        # Handle TIMESTAMPDIFF - very basic
        new_query = re.sub(r'TIMESTAMPDIFF\(SECOND,\s*(.*?),\s*(.*?)\)', 
                           r"(strftime('%s', \2) - strftime('%s', \1))", new_query)
        
        return new_query

    @contextmanager
    def get_cursor(self, dictionary=True):
        connection = None
        cursor = None
        try:
            connection = self.connect()
            if not connection:
                raise Exception("Database connection failed")
            
            if self.use_sqlite:
                cursor = connection.cursor()
            else:
                cursor = connection.cursor(dictionary=dictionary)
            
            yield cursor, connection
        except Exception as e:
            if connection and not self.use_sqlite:
                connection.rollback()
            elif connection and self.use_sqlite:
                # sqlite handles rollback on error if using connection as context manager, 
                # but here we just print
                pass
            print(f"Database error: {e}")
            raise e
        finally:
            if cursor:
                cursor.close()
            if connection:
                connection.close()

    def execute_query(self, query, params=None):
        query = self._prepare_query(query)
        with self.get_cursor() as (cursor, connection):
            cursor.execute(query, params or ())
            connection.commit()
            if self.use_sqlite:
                return cursor.lastrowid
            return cursor.lastrowid

    def execute_transaction(self, operations):
        with self.get_cursor() as (cursor, connection):
            try:
                for query, params in operations:
                    query = self._prepare_query(query)
                    cursor.execute(query, params or ())
                connection.commit()
                return True
            except Exception as e:
                connection.rollback()
                raise e

    def fetch_all(self, query, params=None):
        query = self._prepare_query(query)
        with self.get_cursor() as (cursor, connection):
            cursor.execute(query, params or ())
            return cursor.fetchall()

    def fetch_one(self, query, params=None):
        query = self._prepare_query(query)
        with self.get_cursor() as (cursor, connection):
            cursor.execute(query, params or ())
            return cursor.fetchone()

    def get_timezone_now(self):
        return datetime.now(timezone.utc)

    def calculate_duration(self, start_time, end_time):
        if start_time and end_time:
            def ensure_aware(dt):
                if isinstance(dt, str):
                    try:
                        dt = datetime.fromisoformat(dt.replace('Z', '+00:00'))
                    except:
                        dt = datetime.strptime(dt, '%Y-%m-%d %H:%M:%S').replace(tzinfo=timezone.utc)
                if dt and dt.tzinfo is None:
                    dt = dt.replace(tzinfo=timezone.utc)
                return dt
            start_dt = ensure_aware(start_time)
            end_dt = ensure_aware(end_time)
            if start_dt and end_dt:
                return int((end_dt - start_dt).total_seconds())
        return None

db = Database()
