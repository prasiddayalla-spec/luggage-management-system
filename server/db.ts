import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { ensureDirectories } from './security.ts';

ensureDirectories();

const DB_PATH = path.resolve(process.cwd(), 'database', 'vaultflow.db');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS locations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE,
      venue_type TEXT NOT NULL,
      peak_mode INTEGER NOT NULL DEFAULT 0,
      overdue_hours INTEGER NOT NULL DEFAULT 12,
      total_capacity INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'staff')),
      location_id INTEGER,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      FOREIGN KEY (location_id) REFERENCES locations(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS visitors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      mobile_encrypted TEXT NOT NULL,
      mobile_hash TEXT NOT NULL,
      mobile_masked TEXT NOT NULL,
      mobile_last4_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lockers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      location_id INTEGER NOT NULL,
      locker_number TEXT NOT NULL UNIQUE,
      size TEXT NOT NULL CHECK(size IN ('Small', 'Medium', 'Large')),
      status TEXT NOT NULL CHECK(status IN ('available', 'occupied', 'maintenance')) DEFAULT 'available',
      current_booking_id INTEGER,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (location_id) REFERENCES locations(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_code TEXT NOT NULL UNIQUE,
      visitor_id INTEGER NOT NULL,
      locker_id INTEGER NOT NULL,
      location_id INTEGER NOT NULL,
      luggage_category TEXT NOT NULL,
      luggage_description TEXT NOT NULL,
      size_requested TEXT NOT NULL CHECK(size_requested IN ('Small', 'Medium', 'Large')),
      status TEXT NOT NULL CHECK(status IN ('active', 'overdue', 'retrieved')) DEFAULT 'active',
      deposit_at TEXT NOT NULL,
      retrieval_at TEXT,
      created_by_user_id INTEGER,
      face_verified INTEGER NOT NULL DEFAULT 0,
      face_confidence REAL,
      face_liveness_passed INTEGER NOT NULL DEFAULT 0,
      face_verified_at TEXT,
      otp_verified INTEGER NOT NULL DEFAULT 0,
      otp_verified_type TEXT,
      otp_verified_at TEXT,
      failed_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      is_valuable INTEGER NOT NULL DEFAULT 0,
      is_sample INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (visitor_id) REFERENCES visitors(id) ON DELETE RESTRICT,
      FOREIGN KEY (locker_id) REFERENCES lockers(id) ON DELETE RESTRICT,
      FOREIGN KEY (location_id) REFERENCES locations(id) ON DELETE RESTRICT,
      FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS face_embeddings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id INTEGER NOT NULL UNIQUE,
      visitor_id INTEGER NOT NULL,
      image_path TEXT NOT NULL,
      image_sha256 TEXT NOT NULL,
      encrypted_template_meta TEXT NOT NULL,
      captured_at TEXT NOT NULL,
      FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
      FOREIGN KEY (visitor_id) REFERENCES visitors(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS luggage_images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id INTEGER NOT NULL,
      image_path TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      uploaded_at TEXT NOT NULL,
      FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS otp_verifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id INTEGER NOT NULL,
      otp_type TEXT NOT NULL CHECK(otp_type IN ('last4', 'sms_6digit')),
      code_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 3,
      verified INTEGER NOT NULL DEFAULT 0,
      verified_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS retrieval_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id INTEGER NOT NULL UNIQUE,
      visitor_id INTEGER NOT NULL,
      locker_id INTEGER NOT NULL,
      face_verified INTEGER NOT NULL,
      face_confidence REAL,
      liveness_passed INTEGER NOT NULL,
      otp_verified INTEGER NOT NULL,
      otp_type TEXT NOT NULL,
      manual_face_check INTEGER NOT NULL DEFAULT 0,
      release_mode TEXT NOT NULL DEFAULT 'dual_ai',
      released_by_user_id INTEGER,
      retrieval_receipt_code TEXT NOT NULL UNIQUE,
      retrieved_at TEXT NOT NULL,
      FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE RESTRICT,
      FOREIGN KEY (visitor_id) REFERENCES visitors(id) ON DELETE RESTRICT,
      FOREIGN KEY (locker_id) REFERENCES lockers(id) ON DELETE RESTRICT,
      FOREIGN KEY (released_by_user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_user_id INTEGER,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      details TEXT NOT NULL,
      ip_address TEXT NOT NULL,
      severity TEXT NOT NULL CHECK(severity IN ('info', 'warning', 'critical')) DEFAULT 'info',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_by TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notification_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id INTEGER,
      channel TEXT NOT NULL CHECK(channel IN ('sms', 'whatsapp')),
      recipient_masked TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('queued_unconfigured', 'sent', 'failed')),
      message_preview TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_lockers_location_status ON lockers(location_id, status);
    CREATE INDEX IF NOT EXISTS idx_lockers_size_status ON lockers(size, status);
    CREATE INDEX IF NOT EXISTS idx_bookings_code ON bookings(booking_code);
    CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status);
    CREATE INDEX IF NOT EXISTS idx_bookings_visitor ON bookings(visitor_id);
    CREATE INDEX IF NOT EXISTS idx_visitors_mobile_hash ON visitors(mobile_hash);
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
  `);

  migrateColumns();
  seedInitialData();
}

function ensureColumn(table: string, column: string, definition: string) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function migrateColumns() {
  ensureColumn('bookings', 'is_valuable', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('retrieval_records', 'manual_face_check', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('retrieval_records', 'release_mode', "TEXT NOT NULL DEFAULT 'dual_ai'");
  // Ensure rush_mode key exists on pre-existing databases
  const now = new Date().toISOString();
  db.prepare(`
    INSERT OR IGNORE INTO system_settings (key, value, updated_by, updated_at)
    VALUES ('rush_mode', 'false', 'system', ?)
  `).run(now);
}

function seedInitialData() {
  const locCount = (db.prepare('SELECT COUNT(*) as c FROM locations').get() as { c: number }).c;
  if (locCount > 0) return;

  const now = new Date();

  // 1. Seed 3 high-footfall locations
  const insLoc = db.prepare(`
    INSERT INTO locations (name, code, venue_type, peak_mode, overdue_hours, total_capacity, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const l1 = Number(insLoc.run('Terminal 2 Concourse', 'T2A', 'Airport', 0, 12, 50, now.toISOString()).lastInsertRowid);
  const l2 = Number(insLoc.run('East Pilgrim Gate', 'EPG', 'Temple Complex', 1, 8, 30, now.toISOString()).lastInsertRowid);
  const l3 = Number(insLoc.run('Express Rail Wing', 'ERW', 'Railway Station', 0, 12, 20, now.toISOString()).lastInsertRowid);

  // 2. Seed exactly 100 real lockers across the 3 locations
  const insLocker = db.prepare(`
    INSERT INTO lockers (location_id, locker_number, size, status, current_booking_id, updated_at)
    VALUES (?, ?, ?, 'available', NULL, ?)
  `);

  for (let i = 1; i <= 100; i++) {
    let locationId = l1;
    let prefix = 'A';
    if (i > 50 && i <= 80) {
      locationId = l2;
      prefix = 'B';
    } else if (i > 80) {
      locationId = l3;
      prefix = 'C';
    }
    const size: 'Small' | 'Medium' | 'Large' = i % 5 === 0 ? 'Large' : i % 3 === 0 ? 'Small' : 'Medium';
    const lockerNumber = `${prefix}-${String(i).padStart(3, '0')}`;
    insLocker.run(locationId, lockerNumber, size, now.toISOString());
  }

  // 3. Seed system settings
  const insSetting = db.prepare(`
    INSERT INTO system_settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?)
  `);
  const defaults: Array<[string, string]> = [
    ['organization_name', 'VaultFlow Operations'],
    ['festival_peak_mode', 'false'],
    ['rush_mode', 'false'],
    ['overdue_threshold_hours', '12'],
    ['max_verification_attempts', '3'],
    ['lockout_minutes', '15'],
    ['data_retention_days', '30'],
    ['require_sms_otp_mode', 'optional'],
    ['sms_notifications_enabled', 'true'],
    ['whatsapp_notifications_enabled', 'false'],
  ];
  for (const [k, v] of defaults) {
    insSetting.run(k, v, 'system', now.toISOString());
  }
}

export function logAudit(params: {
  actorUserId?: number | null;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  details: string;
  ipAddress?: string;
  severity?: 'info' | 'warning' | 'critical';
}) {
  db.prepare(`
    INSERT INTO audit_logs (actor_user_id, actor_name, actor_role, action, entity_type, entity_id, details, ip_address, severity, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    params.actorUserId ?? null,
    params.actorName,
    params.actorRole,
    params.action,
    params.entityType,
    params.entityId ?? null,
    params.details,
    params.ipAddress || 'unknown',
    params.severity || 'info',
    new Date().toISOString()
  );
}
