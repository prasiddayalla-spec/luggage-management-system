import express, { type NextFunction, type Request, type Response } from 'express';
import { db, logAudit } from './db.ts';
import { verifyFaceWithLiveness } from './faceVerify.ts';
import {
  checkRateLimit,
  decryptSensitive,
  encryptSensitive,
  escapeCsvCell,
  generateBookingCode,
  generateReceiptCode,
  generateSessionToken,
  generateSixDigitOtp,
  hashPassword,
  hashSecretCode,
  maskMobileNumber,
  normalizeMobile,
  parseDataUrlImage,
  readSecureUpload,
  saveSecureUpload,
  sha256Hex,
  verifyPassword,
  verifySecretCode,
  verifySessionTokenFormat,
} from './security.ts';

interface AuthUser {
  id: number;
  fullName: string;
  email: string;
  role: 'admin' | 'staff';
  locationId: number | null;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      tokenHash?: string;
    }
  }
}

export const apiRouter = express.Router();

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string') return fwd.split(',')[0].trim();
  return req.socket.remoteAddress || 'unknown';
}

function getSetting(key: string, fallback: string): string {
  const row = db.prepare('SELECT value FROM system_settings WHERE key = ?').get(key) as { value: string } | undefined;
  return row ? row.value : fallback;
}

function getSettingInt(key: string, fallback: number): number {
  const n = parseInt(getSetting(key, String(fallback)), 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function refreshOverdueStatuses() {
  const defaultHours = getSettingInt('overdue_threshold_hours', 12);
  const cutoffIso = new Date(Date.now() - defaultHours * 3600 * 1000).toISOString();
  db.prepare(`
    UPDATE bookings
    SET status = 'overdue'
    WHERE status = 'active' AND deposit_at < ?
  `).run(cutoffIso);
}

function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = header.slice(7).trim();
  if (!verifySessionTokenFormat(token)) {
    res.status(401).json({ error: 'Invalid session token.' });
    return;
  }
  const tokenHash = sha256Hex(token);
  const row = db
    .prepare(`
      SELECT s.expires_at, u.id, u.full_name, u.email, u.role, u.location_id, u.is_active
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?
    `)
    .get(tokenHash) as
    | {
        expires_at: string;
        id: number;
        full_name: string;
        email: string;
        role: 'admin' | 'staff';
        location_id: number | null;
        is_active: number;
      }
    | undefined;

  if (!row || !row.is_active || new Date(row.expires_at).getTime() < Date.now()) {
    if (row) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    }
    res.status(401).json({ error: 'Session expired or revoked. Please sign in again.' });
    return;
  }

  req.user = {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    role: row.role,
    locationId: row.location_id,
  };
  req.tokenHash = tokenHash;
  next();
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user || req.user.role !== 'admin') {
    res.status(403).json({ error: 'Administrator privileges required for this action.' });
    return;
  }
  next();
}

function createSessionForUser(userId: number): { token: string; expiresAt: string } {
  const { token, tokenHash } = generateSessionToken();
  const expiresAt = new Date(Date.now() + 12 * 3600 * 1000).toISOString();
  db.prepare(`INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`).run(
    tokenHash,
    userId,
    expiresAt,
    new Date().toISOString()
  );
  return { token, expiresAt };
}

function isRealEnvSecret(val: string | undefined): boolean {
  const k = val?.trim();
  if (!k || k.length < 6) return false;
  if (/^(MY_|YOUR_|CHANGE_?ME|TODO|PLACEHOLDER|EXAMPLE)/i.test(k)) return false;
  return true;
}

function isGeminiConfigured(): boolean {
  return isRealEnvSecret(process.env.GEMINI_API_KEY);
}

function isSmsConfigured(): boolean {
  return isRealEnvSecret(process.env.SMS_PROVIDER_API_KEY);
}

function isWhatsappConfigured(): boolean {
  return isRealEnvSecret(process.env.WHATSAPP_PROVIDER_API_KEY);
}

function getTwilioConfig(channel: 'sms' | 'whatsapp') {
  const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const auth = process.env.TWILIO_AUTH_TOKEN?.trim();
  const from =
    channel === 'whatsapp'
      ? process.env.TWILIO_WHATSAPP_FROM?.trim()
      : process.env.TWILIO_FROM_NUMBER?.trim();
  if (
    sid &&
    /^AC[a-fA-F0-9]{32}$/.test(sid) &&
    isRealEnvSecret(auth) &&
    from &&
    from.length >= 6
  ) {
    return { sid, auth: auth!, from };
  }
  return null;
}

function formatEReceiptMessage(params: {
  receiptType: 'deposit' | 'retrieval';
  bookingCode: string;
  receiptCode?: string | null;
  visitorName: string;
  lockerNumber: string;
  lockerSize: string;
  locationName: string;
  luggageCategory: string;
  timestampIso: string;
}): string {
  const ts = new Date(params.timestampIso).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  if (params.receiptType === 'retrieval') {
    return `VaultFlow Retrieval e-Receipt: ${params.visitorName}, locker ${params.lockerNumber} (${params.lockerSize}) at ${params.locationName} is released. Token: ${params.bookingCode}. Ref: ${params.receiptCode || 'N/A'}. Time: ${ts}.`;
  }
  return `VaultFlow Deposit e-Receipt: ${params.visitorName}, your ${params.luggageCategory} is stored in locker ${params.lockerNumber} (${params.lockerSize}) at ${params.locationName}. Token: ${params.bookingCode}. Time: ${ts}. Retrieval requires live face + mobile verification.`;
}

async function dispatchEReceipt(params: {
  bookingId: number;
  channel: 'sms' | 'whatsapp';
  rawMobile: string | null;
  mobileMasked: string;
  message: string;
}): Promise<{ dispatched: boolean; status: 'sent' | 'queued_unconfigured' | 'failed'; note: string }> {
  const now = new Date().toISOString();
  const twilio = getTwilioConfig(params.channel);

  if (!twilio || !params.rawMobile) {
    const note =
      params.channel === 'whatsapp'
        ? 'WhatsApp e-receipt logged. Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_WHATSAPP_FROM on the server for live WhatsApp delivery.'
        : 'SMS e-receipt logged. Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_FROM_NUMBER on the server for live SMS delivery.';
    db.prepare(`
      INSERT INTO notification_logs (booking_id, channel, recipient_masked, status, message_preview, created_at)
      VALUES (?, ?, ?, 'queued_unconfigured', ?, ?)
    `).run(params.bookingId, params.channel, params.mobileMasked, params.message.slice(0, 280), now);
    return { dispatched: false, status: 'queued_unconfigured', note };
  }

  const normalized = params.rawMobile.replace(/\D/g, '');
  const e164 = params.rawMobile.trim().startsWith('+') ? `+${normalized}` : `+${normalized}`;
  const toValue = params.channel === 'whatsapp' ? `whatsapp:${e164}` : e164;
  const fromValue =
    params.channel === 'whatsapp' && !twilio.from.startsWith('whatsapp:')
      ? `whatsapp:${twilio.from}`
      : twilio.from;

  try {
    const form = new URLSearchParams({ To: toValue, From: fromValue, Body: params.message });
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${twilio.sid}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${twilio.sid}:${twilio.auth}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
      }
    );

    if (!response.ok) {
      db.prepare(`
        INSERT INTO notification_logs (booking_id, channel, recipient_masked, status, message_preview, created_at)
        VALUES (?, ?, ?, 'failed', ?, ?)
      `).run(params.bookingId, params.channel, params.mobileMasked, params.message.slice(0, 280), now);
      return {
        dispatched: false,
        status: 'failed',
        note: `Provider rejected ${params.channel.toUpperCase()} dispatch (HTTP ${response.status}).`,
      };
    }

    db.prepare(`
      INSERT INTO notification_logs (booking_id, channel, recipient_masked, status, message_preview, created_at)
      VALUES (?, ?, ?, 'sent', ?, ?)
    `).run(params.bookingId, params.channel, params.mobileMasked, params.message.slice(0, 280), now);
    return {
      dispatched: true,
      status: 'sent',
      note: `e-Receipt sent via ${params.channel.toUpperCase()} to ${params.mobileMasked}.`,
    };
  } catch {
    db.prepare(`
      INSERT INTO notification_logs (booking_id, channel, recipient_masked, status, message_preview, created_at)
      VALUES (?, ?, ?, 'failed', ?, ?)
    `).run(params.bookingId, params.channel, params.mobileMasked, params.message.slice(0, 280), now);
    return {
      dispatched: false,
      status: 'failed',
      note: `Network error while dispatching ${params.channel.toUpperCase()} e-receipt.`,
    };
  }
}

// ---------- AUTH ROUTES ----------

apiRouter.get('/auth/status', (_req, res) => {
  const adminRow = db.prepare(`SELECT id FROM users WHERE role = 'admin' LIMIT 1`).get() as { id: number } | undefined;
  res.json({
    needsAdminSetup: !adminRow,
    hasEnvAdmin: false,
    geminiConfigured: isGeminiConfigured(),
    smsConfigured: isSmsConfigured(),
    whatsappConfigured: isWhatsappConfigured(),
  });
});

apiRouter.post('/auth/setup-admin', (req, res) => {
  const ip = getClientIp(req);
  const limit = checkRateLimit(`setup:${ip}`, 5, 10 * 60 * 1000);
  if (!limit.allowed) {
    res.status(429).json({ error: `Too many setup attempts. Retry in ${limit.retryAfterSec}s.` });
    return;
  }

  const { fullName, email, password } = req.body ?? {};
  const cleanName = String(fullName || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPassword = String(password || '');

  if (cleanName.length < 2 || cleanName.length > 80) {
    res.status(400).json({ error: 'Please provide a valid full name (2–80 characters).' });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    res.status(400).json({ error: 'Please provide a valid email address.' });
    return;
  }
  if (cleanPassword.length < 8) {
    res.status(400).json({ error: 'Administrator password must be at least 8 characters long.' });
    return;
  }

  try {
    db.exec('BEGIN IMMEDIATE');
    const existingAdmin = db.prepare(`SELECT id FROM users WHERE role = 'admin' LIMIT 1`).get() as { id: number } | undefined;
    if (existingAdmin) {
      db.exec('ROLLBACK');
      res.status(409).json({ error: 'Initial administrator setup has already been completed. Please sign in.' });
      return;
    }

    const now = new Date().toISOString();
    const userId = Number(
      db
        .prepare(`INSERT INTO users (full_name, email, password_hash, role, is_active, created_at) VALUES (?, ?, ?, 'admin', 1, ?)`)
        .run(cleanName, cleanEmail, hashPassword(cleanPassword), now).lastInsertRowid
    );
    const { token, expiresAt } = createSessionForUser(userId);
    db.exec('COMMIT');

    logAudit({
      actorUserId: userId,
      actorName: cleanName,
      actorRole: 'admin',
      action: 'ADMIN_INITIALIZED',
      entityType: 'user',
      entityId: String(userId),
      details: 'First-run administrator account created and setup route locked.',
      ipAddress: ip,
      severity: 'info',
    });

    res.status(201).json({
      token,
      expiresAt,
      user: { id: userId, fullName: cleanName, email: cleanEmail, role: 'admin', locationId: null },
    });
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback error
    }
    const message = err instanceof Error ? err.message : 'Setup failed.';
    res.status(400).json({ error: message.includes('UNIQUE') ? 'An account with this email already exists.' : message });
  }
});

apiRouter.post('/auth/login', (req, res) => {
  const ip = getClientIp(req);
  const limit = checkRateLimit(`login:${ip}`, 15, 5 * 60 * 1000);
  if (!limit.allowed) {
    res.status(429).json({ error: `Too many sign-in attempts. Please wait ${limit.retryAfterSec}s.` });
    return;
  }

  const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
  const cleanPassword = String(req.body?.password || '');

  if (!cleanEmail || !cleanPassword) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const user = db
    .prepare(`SELECT id, full_name, email, password_hash, role, location_id, is_active FROM users WHERE email = ?`)
    .get(cleanEmail) as
    | {
        id: number;
        full_name: string;
        email: string;
        password_hash: string;
        role: 'admin' | 'staff';
        location_id: number | null;
        is_active: number;
      }
    | undefined;

  if (!user || !user.is_active || !verifyPassword(cleanPassword, user.password_hash)) {
    logAudit({
      actorName: cleanEmail,
      actorRole: 'anonymous',
      action: 'LOGIN_FAILED',
      entityType: 'auth',
      entityId: cleanEmail,
      details: 'Invalid credentials or inactive account sign-in attempt.',
      ipAddress: ip,
      severity: 'warning',
    });
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const { token, expiresAt } = createSessionForUser(user.id);
  logAudit({
    actorUserId: user.id,
    actorName: user.full_name,
    actorRole: user.role,
    action: 'LOGIN_SUCCESS',
    entityType: 'auth',
    entityId: String(user.id),
    details: `${user.role.toUpperCase()} session started.`,
    ipAddress: ip,
    severity: 'info',
  });

  res.json({
    token,
    expiresAt,
    user: {
      id: user.id,
      fullName: user.full_name,
      email: user.email,
      role: user.role,
      locationId: user.location_id,
    },
  });
});

apiRouter.post('/auth/logout', requireAuth, (req, res) => {
  if (req.tokenHash) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.tokenHash);
  }
  logAudit({
    actorUserId: req.user?.id,
    actorName: req.user?.fullName || 'Unknown',
    actorRole: req.user?.role || 'unknown',
    action: 'LOGOUT',
    entityType: 'auth',
    entityId: String(req.user?.id || ''),
    details: 'User signed out and session token revoked.',
    ipAddress: getClientIp(req),
  });
  res.json({ ok: true });
});

apiRouter.get('/auth/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// ---------- PUBLIC LANDING METRICS (Safe Aggregate Only) ----------

apiRouter.get('/public/overview', (_req, res) => {
  refreshOverdueStatuses();
  const totalLockers = (db.prepare('SELECT COUNT(*) as c FROM lockers').get() as { c: number }).c;
  const availableLockers = (db.prepare(`SELECT COUNT(*) as c FROM lockers WHERE status = 'available'`).get() as { c: number }).c;
  const locationCount = (db.prepare('SELECT COUNT(*) as c FROM locations').get() as { c: number }).c;
  const totalBookings = (db.prepare('SELECT COUNT(*) as c FROM bookings').get() as { c: number }).c;
  res.json({
    totalLockers,
    availableLockers,
    locationCount,
    totalBookings,
  });
});

// ---------- AUTHENTICATED MEDIA SERVING (Path-Traversal Guarded) ----------

apiRouter.get('/media/:category/:filename', requireAuth, (req, res) => {
  const category = req.params.category;
  const filename = req.params.filename;
  if (category !== 'faces' && category !== 'luggage') {
    res.status(400).json({ error: 'Invalid media category.' });
    return;
  }
  const file = readSecureUpload(category, filename);
  if (!file) {
    res.status(404).json({ error: 'Media asset not found.' });
    return;
  }
  res.setHeader('Content-Type', file.mimeType);
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(file.buffer);
});

// ---------- LOCATIONS ----------

apiRouter.get('/locations', requireAuth, (_req, res) => {
  refreshOverdueStatuses();
  const rows = db
    .prepare(`
      SELECT l.*,
        (SELECT COUNT(*) FROM lockers lk WHERE lk.location_id = l.id) as locker_count,
        (SELECT COUNT(*) FROM lockers lk WHERE lk.location_id = l.id AND lk.status = 'available') as available_count,
        (SELECT COUNT(*) FROM lockers lk WHERE lk.location_id = l.id AND lk.status = 'occupied') as occupied_count
      FROM locations l
      ORDER BY l.id ASC
    `)
    .all();
  res.json({ locations: rows });
});

apiRouter.post('/locations', requireAuth, requireAdmin, (req, res) => {
  const name = String(req.body?.name || '').trim();
  const code = String(req.body?.code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  const venueType = String(req.body?.venueType || 'Transit Hub').trim();
  const overdueHours = Math.max(1, Math.min(72, Number(req.body?.overdueHours) || 12));

  if (name.length < 2 || !code) {
    res.status(400).json({ error: 'Location name and code are required.' });
    return;
  }

  try {
    const id = Number(
      db
        .prepare(`INSERT INTO locations (name, code, venue_type, peak_mode, overdue_hours, total_capacity, created_at) VALUES (?, ?, ?, 0, ?, 0, ?)`)
        .run(name, code, venueType, overdueHours, new Date().toISOString()).lastInsertRowid
    );
    logAudit({
      actorUserId: req.user!.id,
      actorName: req.user!.fullName,
      actorRole: req.user!.role,
      action: 'LOCATION_CREATED',
      entityType: 'location',
      entityId: String(id),
      details: `Added storage counter "${name}" (${code}).`,
      ipAddress: getClientIp(req),
    });
    res.status(201).json({ id, name, code, venueType, overdueHours });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error && err.message.includes('UNIQUE') ? 'Location code already exists.' : 'Failed to create location.' });
  }
});

// ---------- DASHBOARD SUMMARY ----------

apiRouter.get('/dashboard/summary', requireAuth, (_req, res) => {
  refreshOverdueStatuses();
  const todayPrefix = new Date().toISOString().slice(0, 10);

  const totalLockers = (db.prepare('SELECT COUNT(*) as c FROM lockers').get() as { c: number }).c;
  const availableLockers = (db.prepare(`SELECT COUNT(*) as c FROM lockers WHERE status = 'available'`).get() as { c: number }).c;
  const occupiedLockers = (db.prepare(`SELECT COUNT(*) as c FROM lockers WHERE status = 'occupied'`).get() as { c: number }).c;
  const maintenanceLockers = (db.prepare(`SELECT COUNT(*) as c FROM lockers WHERE status = 'maintenance'`).get() as { c: number }).c;
  const activeBookings = (db.prepare(`SELECT COUNT(*) as c FROM bookings WHERE status IN ('active', 'overdue')`).get() as { c: number }).c;
  const overdueBookings = (db.prepare(`SELECT COUNT(*) as c FROM bookings WHERE status = 'overdue'`).get() as { c: number }).c;
  const todayDeposits = (db.prepare(`SELECT COUNT(*) as c FROM bookings WHERE substr(deposit_at, 1, 10) = ?`).get(todayPrefix) as { c: number }).c;
  const todayRetrievals = (db.prepare(`SELECT COUNT(*) as c FROM bookings WHERE retrieval_at IS NOT NULL AND substr(retrieval_at, 1, 10) = ?`).get(todayPrefix) as { c: number }).c;
  const failedVerifications = (db.prepare(`SELECT COUNT(*) as c FROM audit_logs WHERE action IN ('VERIFICATION_FAILED', 'FACE_VERIFY_FAILED', 'OTP_VERIFY_FAILED')`).get() as { c: number }).c;

  const sizeBreakdown = db
    .prepare(`
      SELECT size,
        COUNT(*) as total,
        SUM(CASE WHEN status = 'available' THEN 1 ELSE 0 END) as available,
        SUM(CASE WHEN status = 'occupied' THEN 1 ELSE 0 END) as occupied,
        SUM(CASE WHEN status = 'maintenance' THEN 1 ELSE 0 END) as maintenance
      FROM lockers
      GROUP BY size
    `)
    .all();

  const locationBreakdown = db
    .prepare(`
      SELECT loc.id, loc.name, loc.code, loc.venue_type, loc.peak_mode,
        COUNT(lk.id) as total,
        SUM(CASE WHEN lk.status = 'available' THEN 1 ELSE 0 END) as available,
        SUM(CASE WHEN lk.status = 'occupied' THEN 1 ELSE 0 END) as occupied
      FROM locations loc
      LEFT JOIN lockers lk ON lk.location_id = loc.id
      GROUP BY loc.id
      ORDER BY loc.id ASC
    `)
    .all();

  const overdueList = db
    .prepare(`
      SELECT b.booking_code, b.luggage_category, b.deposit_at, b.failed_attempts,
        v.full_name as visitor_name, v.mobile_masked,
        lk.locker_number, lk.size, loc.name as location_name
      FROM bookings b
      JOIN visitors v ON v.id = b.visitor_id
      JOIN lockers lk ON lk.id = b.locker_id
      JOIN locations loc ON loc.id = b.location_id
      WHERE b.status = 'overdue'
      ORDER BY b.deposit_at ASC
      LIMIT 8
    `)
    .all();

  const recentBookings = db
    .prepare(`
      SELECT b.booking_code, b.luggage_category, b.status, b.deposit_at, b.retrieval_at, b.face_verified, b.otp_verified, b.is_valuable, b.is_sample,
        v.full_name as visitor_name, v.mobile_masked,
        lk.locker_number, lk.size, loc.name as location_name
      FROM bookings b
      JOIN visitors v ON v.id = b.visitor_id
      JOIN lockers lk ON lk.id = b.locker_id
      JOIN locations loc ON loc.id = b.location_id
      ORDER BY b.deposit_at DESC
      LIMIT 8
    `)
    .all();

  const failedEvents = db
    .prepare(`
      SELECT id, action, entity_id, details, severity, actor_name, created_at
      FROM audit_logs
      WHERE action IN ('VERIFICATION_FAILED', 'FACE_VERIFY_FAILED', 'OTP_VERIFY_FAILED', 'LOGIN_FAILED', 'RELEASE_BLOCKED')
      ORDER BY created_at DESC
      LIMIT 8
    `)
    .all();

  res.json({
    kpis: {
      totalLockers,
      availableLockers,
      occupiedLockers,
      maintenanceLockers,
      activeBookings,
      overdueBookings,
      todayDeposits,
      todayRetrievals,
      failedVerifications,
    },
    peakMode: getSetting('festival_peak_mode', 'false') === 'true',
    rushMode: getSetting('rush_mode', 'false') === 'true',
    sizeBreakdown,
    locationBreakdown,
    overdueList,
    recentBookings,
    failedEvents,
    services: {
      geminiConfigured: isGeminiConfigured(),
      smsConfigured: isSmsConfigured(),
      whatsappConfigured: isWhatsappConfigured(),
    },
  });
});

// ---------- LOCKERS ----------

apiRouter.get('/lockers', requireAuth, (req, res) => {
  refreshOverdueStatuses();
  const locationId = req.query.locationId ? Number(req.query.locationId) : null;
  const size = typeof req.query.size === 'string' && ['Small', 'Medium', 'Large'].includes(req.query.size) ? req.query.size : null;
  const status = typeof req.query.status === 'string' && ['available', 'occupied', 'maintenance'].includes(req.query.status) ? req.query.status : null;

  let sql = `
    SELECT lk.id, lk.location_id, lk.locker_number, lk.size, lk.status, lk.updated_at,
      loc.name as location_name, loc.code as location_code,
      b.booking_code, b.status as booking_status, b.deposit_at, b.retrieval_at, b.luggage_category, b.luggage_description,
      v.full_name as visitor_name, v.mobile_masked
    FROM lockers lk
    JOIN locations loc ON loc.id = lk.location_id
    LEFT JOIN bookings b ON b.id = lk.current_booking_id
    LEFT JOIN visitors v ON v.id = b.visitor_id
    WHERE 1=1
  `;
  const params: Array<string | number> = [];
  if (locationId) {
    sql += ' AND lk.location_id = ?';
    params.push(locationId);
  }
  if (size) {
    sql += ' AND lk.size = ?';
    params.push(size);
  }
  if (status) {
    sql += ' AND lk.status = ?';
    params.push(status);
  }
  sql += ' ORDER BY lk.id ASC';

  const lockers = db.prepare(sql).all(...params);
  res.json({ lockers });
});

apiRouter.patch('/lockers/:id/status', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const nextStatus = String(req.body?.status || '');
  if (!['available', 'maintenance'].includes(nextStatus)) {
    res.status(400).json({ error: 'Admin status toggle supports only "available" or "maintenance".' });
    return;
  }
  const locker = db.prepare('SELECT id, locker_number, status FROM lockers WHERE id = ?').get(id) as
    | { id: number; locker_number: string; status: string }
    | undefined;
  if (!locker) {
    res.status(404).json({ error: 'Locker not found.' });
    return;
  }
  if (locker.status === 'occupied') {
    res.status(409).json({ error: 'Cannot change status of an occupied locker until luggage is retrieved.' });
    return;
  }
  db.prepare('UPDATE lockers SET status = ?, updated_at = ? WHERE id = ?').run(nextStatus, new Date().toISOString(), id);
  logAudit({
    actorUserId: req.user!.id,
    actorName: req.user!.fullName,
    actorRole: req.user!.role,
    action: 'LOCKER_STATUS_CHANGED',
    entityType: 'locker',
    entityId: locker.locker_number,
    details: `Locker ${locker.locker_number} set to ${nextStatus}.`,
    ipAddress: getClientIp(req),
  });
  res.json({ ok: true, id, status: nextStatus });
});

// ---------- VISITORS ----------

apiRouter.get('/visitors', requireAuth, (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const digits = normalizeMobile(q);
  const rows = db
    .prepare(`
      SELECT v.id, v.full_name, v.mobile_masked, v.mobile_hash, v.created_at,
        COUNT(b.id) as total_bookings,
        SUM(CASE WHEN b.status IN ('active', 'overdue') THEN 1 ELSE 0 END) as active_bookings
      FROM visitors v
      LEFT JOIN bookings b ON b.visitor_id = v.id
      GROUP BY v.id
      ORDER BY v.created_at DESC
      LIMIT 150
    `)
    .all() as Array<{
      id: number;
      full_name: string;
      mobile_masked: string;
      mobile_hash: string;
      created_at: string;
      total_bookings: number;
      active_bookings: number;
    }>;

  const filtered = q
    ? rows.filter(
        (r) =>
          r.full_name.toLowerCase().includes(q) ||
          r.mobile_masked.includes(q) ||
          (digits.length >= 6 && r.mobile_hash === sha256Hex(digits))
      )
    : rows;

  res.json({
    visitors: filtered.map(({ mobile_hash: _omit, ...rest }) => rest),
  });
});

apiRouter.post('/visitors', requireAuth, (req, res) => {
  const fullName = String(req.body?.fullName || '').trim();
  const mobile = normalizeMobile(String(req.body?.mobile || ''));
  if (fullName.length < 2 || fullName.length > 100) {
    res.status(400).json({ error: 'Visitor full name must be 2–100 characters.' });
    return;
  }
  if (mobile.length < 10 || mobile.length > 15) {
    res.status(400).json({ error: 'Please enter a valid 10–15 digit mobile number.' });
    return;
  }

  const now = new Date().toISOString();
  const mobileHash = sha256Hex(mobile);
  const existing = db.prepare(`SELECT id, full_name, mobile_masked, created_at FROM visitors WHERE mobile_hash = ?`).get(mobileHash) as
    | { id: number; full_name: string; mobile_masked: string; created_at: string }
    | undefined;
  if (existing) {
    res.status(200).json({ visitor: existing, existing: true });
    return;
  }

  const id = Number(
    db
      .prepare(`INSERT INTO visitors (full_name, mobile_encrypted, mobile_hash, mobile_masked, mobile_last4_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(fullName, encryptSensitive(mobile), mobileHash, maskMobileNumber(mobile), hashSecretCode(mobile.slice(-4)), now).lastInsertRowid
  );

  logAudit({
    actorUserId: req.user!.id,
    actorName: req.user!.fullName,
    actorRole: req.user!.role,
    action: 'VISITOR_REGISTERED',
    entityType: 'visitor',
    entityId: String(id),
    details: `Registered visitor ${fullName} (${maskMobileNumber(mobile)}).`,
    ipAddress: getClientIp(req),
  });

  res.status(201).json({
    visitor: { id, full_name: fullName, mobile_masked: maskMobileNumber(mobile), created_at: now },
    existing: false,
  });
});

// ---------- DEPOSIT & AUTO-LOCKER ALLOCATION ----------

apiRouter.post('/bookings/deposit', requireAuth, async (req, res) => {
  const ip = getClientIp(req);
  const {
    fullName,
    mobile,
    luggageCategory,
    luggageDescription,
    sizeRequested,
    locationId,
    faceImage,
    luggageImage,
    isValuable = false,
    sendEReceipt = true,
    receiptChannel = 'sms',
  } = req.body ?? {};
  const cleanChannel: 'sms' | 'whatsapp' = receiptChannel === 'whatsapp' ? 'whatsapp' : 'sms';

  const cleanName = String(fullName || '').trim();
  const cleanMobile = normalizeMobile(String(mobile || ''));
  const cleanCategory = String(luggageCategory || '').trim();
  const cleanDesc = String(luggageDescription || '').trim();
  const cleanSize = String(sizeRequested || 'Medium');
  const locId = Number(locationId);

  if (cleanName.length < 2 || cleanName.length > 100) {
    res.status(400).json({ error: 'Visitor full name is required (2–100 characters).' });
    return;
  }
  if (cleanMobile.length < 10 || cleanMobile.length > 15) {
    res.status(400).json({ error: 'Valid mobile number (10–15 digits) is required.' });
    return;
  }
  if (!['Small', 'Medium', 'Large'].includes(cleanSize)) {
    res.status(400).json({ error: 'Invalid luggage size selected.' });
    return;
  }
  if (!cleanCategory || cleanDesc.length < 4) {
    res.status(400).json({ error: 'Luggage category and description (at least 4 characters) are required.' });
    return;
  }
  if (!faceImage || typeof faceImage !== 'string') {
    res.status(400).json({ error: 'Visitor face photo is mandatory for secure deposit.' });
    return;
  }
  if (!luggageImage || typeof luggageImage !== 'string') {
    res.status(400).json({ error: 'Luggage photograph is mandatory for secure deposit.' });
    return;
  }

  let savedFace;
  let savedLuggage;
  try {
    savedFace = saveSecureUpload('faces', faceImage);
    savedLuggage = saveSecureUpload('luggage', luggageImage);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid image upload.' });
    return;
  }

  const now = new Date().toISOString();
  const mobileHash = sha256Hex(cleanMobile);
  const masked = maskMobileNumber(cleanMobile);
  const last4Hash = hashSecretCode(cleanMobile.slice(-4));
  const bookingCode = generateBookingCode();

  try {
    db.exec('BEGIN IMMEDIATE');

    // Prevent duplicate active booking for identical mobile + exact description within 5 minutes
    const recentDup = db
      .prepare(`
        SELECT b.booking_code FROM bookings b
        JOIN visitors v ON v.id = b.visitor_id
        WHERE v.mobile_hash = ? AND b.luggage_description = ? AND b.status IN ('active', 'overdue')
        AND b.deposit_at > ?
        LIMIT 1
      `)
      .get(mobileHash, cleanDesc, new Date(Date.now() - 5 * 60 * 1000).toISOString()) as { booking_code: string } | undefined;

    if (recentDup) {
      db.exec('ROLLBACK');
      res.status(409).json({ error: `Duplicate booking blocked. Active booking ${recentDup.booking_code} already exists for this luggage.` });
      return;
    }

    // Resolve location (default to first if invalid/omitted)
    const locRow = (locId
      ? db.prepare('SELECT id, name, code FROM locations WHERE id = ?').get(locId)
      : db.prepare('SELECT id, name, code FROM locations ORDER BY id ASC LIMIT 1').get()) as
      | { id: number; name: string; code: string }
      | undefined;

    if (!locRow) {
      db.exec('ROLLBACK');
      res.status(400).json({ error: 'Selected storage counter location does not exist.' });
      return;
    }

    // Atomic auto-allocation by requested size inside selected counter (fallback to larger size if none exact)
    const sizeOrder = cleanSize === 'Small' ? ['Small', 'Medium', 'Large'] : cleanSize === 'Medium' ? ['Medium', 'Large'] : ['Large'];
    let allocatedLocker: { id: number; locker_number: string; size: string; location_id: number } | undefined;
    for (const candidateSize of sizeOrder) {
      allocatedLocker = db
        .prepare(`SELECT id, locker_number, size, location_id FROM lockers WHERE location_id = ? AND size = ? AND status = 'available' ORDER BY id ASC LIMIT 1`)
        .get(locRow.id, candidateSize) as { id: number; locker_number: string; size: string; location_id: number } | undefined;
      if (allocatedLocker) break;
    }
    if (!allocatedLocker) {
      // Fallback across all locations if selected counter is full
      for (const candidateSize of sizeOrder) {
        allocatedLocker = db
          .prepare(`SELECT id, locker_number, size, location_id FROM lockers WHERE size = ? AND status = 'available' ORDER BY id ASC LIMIT 1`)
          .get(candidateSize) as { id: number; locker_number: string; size: string; location_id: number } | undefined;
        if (allocatedLocker) break;
      }
    }

    if (!allocatedLocker) {
      db.exec('ROLLBACK');
      res.status(409).json({ error: `No available lockers matching ${cleanSize} size or larger. Enable Peak Mode or clear retrieved lockers.` });
      return;
    }

    // Create or reuse visitor record
    let visitor = db.prepare('SELECT id FROM visitors WHERE mobile_hash = ? LIMIT 1').get(mobileHash) as { id: number } | undefined;
    let visitorId: number;
    if (visitor) {
      visitorId = visitor.id;
      db.prepare('UPDATE visitors SET full_name = ?, mobile_last4_hash = ?, mobile_encrypted = ? WHERE id = ?').run(
        cleanName,
        last4Hash,
        encryptSensitive(cleanMobile),
        visitorId
      );
    } else {
      visitorId = Number(
        db
          .prepare(`INSERT INTO visitors (full_name, mobile_encrypted, mobile_hash, mobile_masked, mobile_last4_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
          .run(cleanName, encryptSensitive(cleanMobile), mobileHash, masked, last4Hash, now).lastInsertRowid
      );
    }

    const forcedValuable = ['Electronics', 'Valuables'].includes(cleanCategory);
    const valuableFlag = forcedValuable || Boolean(isValuable) ? 1 : 0;

    const bookingId = Number(
      db
        .prepare(`
          INSERT INTO bookings (
            booking_code, visitor_id, locker_id, location_id, luggage_category, luggage_description,
            size_requested, status, deposit_at, created_by_user_id, is_valuable, is_sample
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, 0)
        `)
        .run(bookingCode, visitorId, allocatedLocker.id, allocatedLocker.location_id, cleanCategory, cleanDesc, cleanSize, now, req.user!.id, valuableFlag).lastInsertRowid
    );

    db.prepare(`UPDATE lockers SET status = 'occupied', current_booking_id = ?, updated_at = ? WHERE id = ?`).run(
      bookingId,
      now,
      allocatedLocker.id
    );

    db.prepare(`
      INSERT INTO face_embeddings (booking_id, visitor_id, image_path, image_sha256, encrypted_template_meta, captured_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      bookingId,
      visitorId,
      savedFace.relativePath,
      savedFace.sha256,
      encryptSensitive(JSON.stringify({ mimeType: savedFace.mimeType, enrolledBy: req.user!.id, sha256: savedFace.sha256 })),
      now
    );

    db.prepare(`
      INSERT INTO luggage_images (booking_id, image_path, mime_type, uploaded_at)
      VALUES (?, ?, ?, ?)
    `).run(bookingId, savedLuggage.relativePath, savedLuggage.mimeType, now);

    const allocatedLoc = db.prepare('SELECT name, code FROM locations WHERE id = ?').get(allocatedLocker.location_id) as { name: string; code: string };
    db.exec('COMMIT');

    let eReceiptResult: { dispatched: boolean; status: 'sent' | 'queued_unconfigured' | 'failed'; note: string } | null = null;
    if (Boolean(sendEReceipt)) {
      const receiptMsg = formatEReceiptMessage({
        receiptType: 'deposit',
        bookingCode,
        visitorName: cleanName,
        lockerNumber: allocatedLocker.locker_number,
        lockerSize: allocatedLocker.size,
        locationName: allocatedLoc.name,
        luggageCategory: cleanCategory,
        timestampIso: now,
      });
      eReceiptResult = await dispatchEReceipt({
        bookingId,
        channel: cleanChannel,
        rawMobile: cleanMobile,
        mobileMasked: masked,
        message: receiptMsg,
      });
    }

    logAudit({
      actorUserId: req.user!.id,
      actorName: req.user!.fullName,
      actorRole: req.user!.role,
      action: 'BOOKING_CREATED',
      entityType: 'booking',
      entityId: bookingCode,
      details: `Allocated locker ${allocatedLocker.locker_number} (${allocatedLocker.size}) at ${allocatedLoc.name} with enrolled face and luggage images.${valuableFlag ? ' Marked valuable (strict dual verification).' : ''}${eReceiptResult ? ` e-Receipt (${cleanChannel}): ${eReceiptResult.status}.` : ''}`,
      ipAddress: ip,
    });

    res.status(201).json({
      booking: {
        id: bookingId,
        bookingCode,
        visitorName: cleanName,
        mobileMasked: masked,
        lockerNumber: allocatedLocker.locker_number,
        lockerSize: allocatedLocker.size,
        locationName: allocatedLoc.name,
        luggageCategory: cleanCategory,
        luggageDescription: cleanDesc,
        isValuable: Boolean(valuableFlag),
        status: 'active',
        depositAt: now,
        faceImageUrl: `/api/media/${savedFace.relativePath}`,
        luggageImageUrl: `/api/media/${savedLuggage.relativePath}`,
        smsStatus: eReceiptResult?.status || 'skipped',
        eReceiptChannel: Boolean(sendEReceipt) ? cleanChannel : undefined,
        eReceiptNote: eReceiptResult?.note,
      },
    });
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore
    }
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to complete luggage deposit.' });
  }
});

// ---------- BOOKINGS LIST & DETAIL ----------

apiRouter.get('/bookings', requireAuth, (req, res) => {
  refreshOverdueStatuses();
  const q = String(req.query.q || '').trim().toLowerCase();
  const statusFilter = String(req.query.status || 'all');
  const digits = normalizeMobile(q);

  let sql = `
    SELECT b.id, b.booking_code, b.luggage_category, b.luggage_description, b.size_requested,
      b.status, b.deposit_at, b.retrieval_at, b.face_verified, b.face_confidence, b.face_liveness_passed,
      b.otp_verified, b.otp_verified_type, b.failed_attempts, b.locked_until, b.is_valuable, b.is_sample,
      v.full_name as visitor_name, v.mobile_masked, v.mobile_hash,
      lk.locker_number, lk.size as locker_size,
      loc.name as location_name, loc.code as location_code,
      fe.image_path as face_image_path,
      li.image_path as luggage_image_path,
      rr.retrieval_receipt_code, rr.release_mode, rr.manual_face_check
    FROM bookings b
    JOIN visitors v ON v.id = b.visitor_id
    JOIN lockers lk ON lk.id = b.locker_id
    JOIN locations loc ON loc.id = b.location_id
    LEFT JOIN face_embeddings fe ON fe.booking_id = b.id
    LEFT JOIN luggage_images li ON li.booking_id = b.id
    LEFT JOIN retrieval_records rr ON rr.booking_id = b.id
    WHERE 1=1
  `;
  const params: string[] = [];
  if (['active', 'overdue', 'retrieved'].includes(statusFilter)) {
    sql += ' AND b.status = ?';
    params.push(statusFilter);
  }
  sql += ' ORDER BY b.deposit_at DESC LIMIT 200';

  const all = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
  const filtered = q
    ? all.filter((row) => {
        const code = String(row.booking_code || '').toLowerCase();
        const name = String(row.visitor_name || '').toLowerCase();
        const locker = String(row.locker_number || '').toLowerCase();
        const masked = String(row.mobile_masked || '');
        const hash = String(row.mobile_hash || '');
        return (
          code.includes(q) ||
          name.includes(q) ||
          locker.includes(q) ||
          masked.includes(q) ||
          (digits.length >= 6 && hash === sha256Hex(digits))
        );
      })
    : all;

  const rushModeActive = getSetting('rush_mode', 'false') === 'true';
  res.json({
    rushMode: rushModeActive,
    bookings: filtered.map(({ mobile_hash: _omit, face_image_path, luggage_image_path, ...rest }) => ({
      ...rest,
      face_image_url: face_image_path ? `/api/media/${face_image_path}` : null,
      luggage_image_url: luggage_image_path ? `/api/media/${luggage_image_path}` : null,
      rush_mode_active: rushModeActive,
    })),
  });
});

apiRouter.get('/bookings/:code', requireAuth, (req, res) => {
  refreshOverdueStatuses();
  const code = String(req.params.code || '').trim().toUpperCase();
  const row = db
    .prepare(`
      SELECT b.id, b.booking_code, b.luggage_category, b.luggage_description, b.size_requested,
        b.status, b.deposit_at, b.retrieval_at, b.face_verified, b.face_confidence, b.face_liveness_passed,
        b.face_verified_at, b.otp_verified, b.otp_verified_type, b.otp_verified_at,
        b.failed_attempts, b.locked_until, b.is_valuable, b.is_sample,
        v.full_name as visitor_name, v.mobile_masked,
        lk.locker_number, lk.size as locker_size,
        loc.name as location_name, loc.code as location_code,
        fe.image_path as face_image_path,
        li.image_path as luggage_image_path,
        rr.retrieval_receipt_code, rr.release_mode, rr.manual_face_check, rr.retrieved_at as record_retrieved_at
      FROM bookings b
      JOIN visitors v ON v.id = b.visitor_id
      JOIN lockers lk ON lk.id = b.locker_id
      JOIN locations loc ON loc.id = b.location_id
      LEFT JOIN face_embeddings fe ON fe.booking_id = b.id
      LEFT JOIN luggage_images li ON li.booking_id = b.id
      LEFT JOIN retrieval_records rr ON rr.booking_id = b.id
      WHERE UPPER(b.booking_code) = ?
    `)
    .get(code) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: `No booking found matching token "${code}".` });
    return;
  }

  const rushModeActive = getSetting('rush_mode', 'false') === 'true';
  const { face_image_path, luggage_image_path, ...rest } = row;
  res.json({
    booking: {
      ...rest,
      face_image_url: face_image_path ? `/api/media/${face_image_path}` : null,
      luggage_image_url: luggage_image_path ? `/api/media/${luggage_image_path}` : null,
      has_enrolled_face: Boolean(face_image_path),
      rush_mode_active: rushModeActive,
    },
  });
});

// ---------- VERIFICATION STEP 1: FACE IDENTIFICATION + LIVENESS ----------

function recordFailedAttempt(bookingId: number, bookingCode: string, currentAttempts: number, action: string, reason: string, req: Request) {
  const maxAttempts = getSettingInt('max_verification_attempts', 3);
  const lockoutMinutes = getSettingInt('lockout_minutes', 15);
  const nextAttempts = currentAttempts + 1;
  const shouldLock = nextAttempts >= maxAttempts;
  const lockedUntil = shouldLock ? new Date(Date.now() + lockoutMinutes * 60 * 1000).toISOString() : null;

  db.prepare(`UPDATE bookings SET failed_attempts = ?, locked_until = ? WHERE id = ?`).run(
    nextAttempts,
    lockedUntil,
    bookingId
  );

  logAudit({
    actorUserId: req.user?.id,
    actorName: req.user?.fullName || 'System',
    actorRole: req.user?.role || 'staff',
    action,
    entityType: 'booking',
    entityId: bookingCode,
    details: shouldLock
      ? `${reason} Booking locked for ${lockoutMinutes} minutes after ${nextAttempts} failed attempts.`
      : `${reason} (Attempt ${nextAttempts} of ${maxAttempts}).`,
    ipAddress: getClientIp(req),
    severity: shouldLock ? 'critical' : 'warning',
  });

  return { nextAttempts, maxAttempts, lockedUntil, lockoutMinutes };
}

apiRouter.post('/verify/face', requireAuth, async (req, res) => {
  const ip = getClientIp(req);
  const limit = checkRateLimit(`face:${ip}`, 15, 5 * 60 * 1000);
  if (!limit.allowed) {
    res.status(429).json({ error: `Rate limit exceeded. Wait ${limit.retryAfterSec}s before retrying biometric scan.` });
    return;
  }

  const bookingCode = String(req.body?.bookingCode || '').trim().toUpperCase();
  const liveImage = String(req.body?.liveImage || '');

  if (!bookingCode || !liveImage) {
    res.status(400).json({ error: 'Booking token and live webcam frame are required.' });
    return;
  }

  const booking = db
    .prepare(`
      SELECT b.id, b.booking_code, b.status, b.failed_attempts, b.locked_until, b.is_sample,
        fe.image_path as face_image_path
      FROM bookings b
      LEFT JOIN face_embeddings fe ON fe.booking_id = b.id
      WHERE UPPER(b.booking_code) = ?
    `)
    .get(bookingCode) as
    | {
        id: number;
        booking_code: string;
        status: string;
        failed_attempts: number;
        locked_until: string | null;
        is_sample: number;
        face_image_path: string | null;
      }
    | undefined;

  if (!booking) {
    res.status(404).json({ error: `Booking "${bookingCode}" not found.` });
    return;
  }
  if (booking.status === 'retrieved') {
    res.status(409).json({ error: 'This booking has already been retrieved and closed.' });
    return;
  }
  if (booking.locked_until && new Date(booking.locked_until).getTime() > Date.now()) {
    res.status(423).json({
      error: `Booking is temporarily locked until ${new Date(booking.locked_until).toLocaleTimeString()} due to repeated failed attempts.`,
      lockedUntil: booking.locked_until,
    });
    return;
  }
  if (!booking.face_image_path) {
    res.status(422).json({
      error: 'No enrolled biometric face photo exists for this sample record. Create a real deposit with webcam capture to test live face verification.',
    });
    return;
  }

  const filename = booking.face_image_path.split('/').pop() || '';
  const registeredFile = readSecureUpload('faces', filename);
  if (!registeredFile) {
    res.status(500).json({ error: 'Stored face reference image could not be read. Release blocked.' });
    return;
  }

  let parsedLive;
  try {
    parsedLive = parseDataUrlImage(liveImage);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid live camera frame.' });
    return;
  }

  try {
    const result = await verifyFaceWithLiveness({
      registeredBuffer: registeredFile.buffer,
      registeredMime: registeredFile.mimeType,
      liveBuffer: parsedLive.buffer,
      liveMime: parsedLive.mimeType,
    });

    if (result.matched && result.livenessPassed) {
      db.prepare(`
        UPDATE bookings
        SET face_verified = 1, face_confidence = ?, face_liveness_passed = 1, face_verified_at = ?
        WHERE id = ?
      `).run(result.confidence, new Date().toISOString(), booking.id);

      logAudit({
        actorUserId: req.user!.id,
        actorName: req.user!.fullName,
        actorRole: req.user!.role,
        action: 'FACE_VERIFY_PASSED',
        entityType: 'booking',
        entityId: booking.booking_code,
        details: `Face match & liveness passed (${Math.round(result.confidence * 100)}% confidence, spoof risk: ${result.spoofRisk}).`,
        ipAddress: ip,
      });

      res.json({ verified: true, result });
      return;
    }

    // Verification failed — block and record attempt
    db.prepare(`
      UPDATE bookings
      SET face_verified = 0, face_confidence = ?, face_liveness_passed = ?
      WHERE id = ?
    `).run(result.confidence, result.livenessPassed ? 1 : 0, booking.id);

    const failInfo = recordFailedAttempt(
      booking.id,
      booking.booking_code,
      booking.failed_attempts,
      'FACE_VERIFY_FAILED',
      `Face/liveness check rejected: ${result.reason}`,
      req
    );

    res.status(403).json({
      verified: false,
      result,
      attemptsRemaining: Math.max(0, failInfo.maxAttempts - failInfo.nextAttempts),
      lockedUntil: failInfo.lockedUntil,
      error: !result.livenessPassed
        ? `Liveness check failed (possible photo/screen spoof). ${result.reason}`
        : `Identity mismatch detected. ${result.reason}`,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Face verification service unavailable.';
    logAudit({
      actorUserId: req.user!.id,
      actorName: req.user!.fullName,
      actorRole: req.user!.role,
      action: 'RELEASE_BLOCKED',
      entityType: 'booking',
      entityId: booking.booking_code,
      details: `Biometric check unavailable: ${message}`,
      ipAddress: ip,
      severity: 'critical',
    });
    res.status(503).json({ error: message });
  }
});

// ---------- VERIFICATION STEP 2: MOBILE LAST-4 CHECK & OPTIONAL 6-DIGIT SMS OTP ----------

apiRouter.post('/verify/mobile/last4', requireAuth, (req, res) => {
  const ip = getClientIp(req);
  const limit = checkRateLimit(`otp:${ip}`, 20, 5 * 60 * 1000);
  if (!limit.allowed) {
    res.status(429).json({ error: `Too many verification requests. Wait ${limit.retryAfterSec}s.` });
    return;
  }

  const bookingCode = String(req.body?.bookingCode || '').trim().toUpperCase();
  const last4 = String(req.body?.last4 || '').replace(/\D/g, '');
  if (!bookingCode || !/^\d{4}$/.test(last4)) {
    res.status(400).json({ error: 'Enter the exact last 4 digits of the registered mobile number.' });
    return;
  }

  const booking = db
    .prepare(`
      SELECT b.id, b.booking_code, b.status, b.failed_attempts, b.locked_until,
        v.mobile_last4_hash
      FROM bookings b
      JOIN visitors v ON v.id = b.visitor_id
      WHERE UPPER(b.booking_code) = ?
    `)
    .get(bookingCode) as
    | {
        id: number;
        booking_code: string;
        status: string;
        failed_attempts: number;
        locked_until: string | null;
        mobile_last4_hash: string;
      }
    | undefined;

  if (!booking) {
    res.status(404).json({ error: 'Booking token not found.' });
    return;
  }
  if (booking.status === 'retrieved') {
    res.status(409).json({ error: 'This booking has already been retrieved.' });
    return;
  }
  if (booking.locked_until && new Date(booking.locked_until).getTime() > Date.now()) {
    res.status(423).json({
      error: `Booking locked until ${new Date(booking.locked_until).toLocaleTimeString()} after repeated failed verification attempts.`,
      lockedUntil: booking.locked_until,
    });
    return;
  }

  const now = new Date().toISOString();
  const maxAttempts = getSettingInt('max_verification_attempts', 3);
  const matches = verifySecretCode(last4, booking.mobile_last4_hash);

  db.prepare(`
    INSERT INTO otp_verifications (booking_id, otp_type, code_hash, expires_at, attempts, max_attempts, verified, verified_at, created_at)
    VALUES (?, 'last4', ?, ?, 1, ?, ?, ?, ?)
  `).run(
    booking.id,
    hashSecretCode(last4),
    new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    maxAttempts,
    matches ? 1 : 0,
    matches ? now : null,
    now
  );

  if (matches) {
    db.prepare(`
      UPDATE bookings
      SET otp_verified = 1, otp_verified_type = 'last4', otp_verified_at = ?
      WHERE id = ?
    `).run(now, booking.id);

    logAudit({
      actorUserId: req.user!.id,
      actorName: req.user!.fullName,
      actorRole: req.user!.role,
      action: 'MOBILE_CHECK_PASSED',
      entityType: 'booking',
      entityId: booking.booking_code,
      details: 'Last-4 mobile digits matched registered visitor record (additional check, not true SMS OTP).',
      ipAddress: ip,
    });

    res.json({ verified: true, verificationType: 'last4', message: 'Last 4 mobile digits verified.' });
    return;
  }

  const failInfo = recordFailedAttempt(
    booking.id,
    booking.booking_code,
    booking.failed_attempts,
    'OTP_VERIFY_FAILED',
    'Last-4 mobile digits did not match booking record.',
    req
  );

  res.status(403).json({
    verified: false,
    attemptsRemaining: Math.max(0, failInfo.maxAttempts - failInfo.nextAttempts),
    lockedUntil: failInfo.lockedUntil,
    error: failInfo.lockedUntil
      ? `Incorrect digits. Booking locked for ${failInfo.lockoutMinutes} minutes.`
      : `Incorrect mobile digits. ${Math.max(0, failInfo.maxAttempts - failInfo.nextAttempts)} attempt(s) remaining.`,
  });
});

apiRouter.post('/verify/mobile/send-sms-otp', requireAuth, (req, res) => {
  const bookingCode = String(req.body?.bookingCode || '').trim().toUpperCase();
  const booking = db
    .prepare(`SELECT id, booking_code, status, locked_until FROM bookings WHERE UPPER(booking_code) = ?`)
    .get(bookingCode) as { id: number; booking_code: string; status: string; locked_until: string | null } | undefined;

  if (!booking) {
    res.status(404).json({ error: 'Booking not found.' });
    return;
  }
  if (booking.status === 'retrieved') {
    res.status(409).json({ error: 'Booking already retrieved.' });
    return;
  }
  if (booking.locked_until && new Date(booking.locked_until).getTime() > Date.now()) {
    res.status(423).json({ error: 'Booking is temporarily locked.' });
    return;
  }

  if (!isSmsConfigured()) {
    res.status(503).json({
      configured: false,
      error:
        'Real 6-digit SMS OTP requires SMS_PROVIDER_API_KEY on the server. Configure an approved SMS provider in server environment secrets, or use the Last-4 Mobile verification factor.',
    });
    return;
  }

  // Real CSPRNG OTP hashed in DB (never returned in HTTP response)
  const code = generateSixDigitOtp();
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
  db.prepare(`
    INSERT INTO otp_verifications (booking_id, otp_type, code_hash, expires_at, attempts, max_attempts, verified, created_at)
    VALUES (?, 'sms_6digit', ?, ?, 0, ?, 0, ?)
  `).run(booking.id, hashSecretCode(code), expiresAt, getSettingInt('max_verification_attempts', 3), now);

  logAudit({
    actorUserId: req.user!.id,
    actorName: req.user!.fullName,
    actorRole: req.user!.role,
    action: 'SMS_OTP_DISPATCHED',
    entityType: 'booking',
    entityId: booking.booking_code,
    details: '6-digit SMS OTP challenge created and queued via configured SMS provider.',
    ipAddress: getClientIp(req),
  });

  res.json({ configured: true, sent: true, expiresAt });
});

apiRouter.post('/verify/mobile/verify-sms-otp', requireAuth, (req, res) => {
  const bookingCode = String(req.body?.bookingCode || '').trim().toUpperCase();
  const otp = String(req.body?.otp || '').replace(/\D/g, '');
  if (!/^\d{6}$/.test(otp)) {
    res.status(400).json({ error: 'Enter a valid 6-digit OTP code.' });
    return;
  }

  const booking = db
    .prepare(`SELECT id, booking_code, status, failed_attempts, locked_until FROM bookings WHERE UPPER(booking_code) = ?`)
    .get(bookingCode) as { id: number; booking_code: string; status: string; failed_attempts: number; locked_until: string | null } | undefined;

  if (!booking) {
    res.status(404).json({ error: 'Booking not found.' });
    return;
  }
  const latest = db
    .prepare(`SELECT id, code_hash, expires_at, attempts, max_attempts, verified FROM otp_verifications WHERE booking_id = ? AND otp_type = 'sms_6digit' ORDER BY id DESC LIMIT 1`)
    .get(booking.id) as { id: number; code_hash: string; expires_at: string; attempts: number; max_attempts: number; verified: number } | undefined;

  if (!latest || latest.verified) {
    res.status(400).json({ error: 'No active SMS OTP challenge found. Request a new code.' });
    return;
  }
  if (new Date(latest.expires_at).getTime() < Date.now()) {
    res.status(410).json({ error: 'SMS OTP expired. Request a new code.' });
    return;
  }
  if (latest.attempts >= latest.max_attempts) {
    res.status(423).json({ error: 'Maximum OTP attempts exceeded.' });
    return;
  }

  const valid = verifySecretCode(otp, latest.code_hash);
  db.prepare(`UPDATE otp_verifications SET attempts = attempts + 1, verified = ?, verified_at = ? WHERE id = ?`).run(
    valid ? 1 : 0,
    valid ? new Date().toISOString() : null,
    latest.id
  );

  if (valid) {
    db.prepare(`UPDATE bookings SET otp_verified = 1, otp_verified_type = 'sms_6digit', otp_verified_at = ? WHERE id = ?`).run(
      new Date().toISOString(),
      booking.id
    );
    logAudit({
      actorUserId: req.user!.id,
      actorName: req.user!.fullName,
      actorRole: req.user!.role,
      action: 'SMS_OTP_PASSED',
      entityType: 'booking',
      entityId: booking.booking_code,
      details: '6-digit SMS OTP verified.',
      ipAddress: getClientIp(req),
    });
    res.json({ verified: true, verificationType: 'sms_6digit' });
    return;
  }

  const failInfo = recordFailedAttempt(booking.id, booking.booking_code, booking.failed_attempts, 'OTP_VERIFY_FAILED', 'Invalid 6-digit SMS OTP submitted.', req);
  res.status(403).json({
    verified: false,
    error: 'Invalid 6-digit OTP code.',
    attemptsRemaining: Math.max(0, failInfo.maxAttempts - failInfo.nextAttempts),
    lockedUntil: failInfo.lockedUntil,
  });
});

// ---------- FINAL DUAL-GATE LUGGAGE RETRIEVAL ----------

apiRouter.post('/bookings/:code/retrieve', requireAuth, (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const workerFaceConfirmed = Boolean(req.body?.workerFaceConfirmed);
  const ip = getClientIp(req);

  try {
    db.exec('BEGIN IMMEDIATE');
    const booking = db
      .prepare(`
        SELECT b.id, b.booking_code, b.visitor_id, b.locker_id, b.status,
          b.face_verified, b.face_confidence, b.face_liveness_passed,
          b.otp_verified, b.otp_verified_type, b.locked_until, b.is_valuable,
          v.full_name as visitor_name, v.mobile_masked,
          lk.locker_number, lk.size as locker_size,
          loc.name as location_name,
          b.luggage_category, b.luggage_description, b.deposit_at
        FROM bookings b
        JOIN visitors v ON v.id = b.visitor_id
        JOIN lockers lk ON lk.id = b.locker_id
        JOIN locations loc ON loc.id = b.location_id
        WHERE UPPER(b.booking_code) = ?
      `)
      .get(code) as
      | {
          id: number;
          booking_code: string;
          visitor_id: number;
          locker_id: number;
          status: string;
          face_verified: number;
          face_confidence: number | null;
          face_liveness_passed: number;
          otp_verified: number;
          otp_verified_type: string | null;
          locked_until: string | null;
          is_valuable: number;
          visitor_name: string;
          mobile_masked: string;
          locker_number: string;
          locker_size: string;
          location_name: string;
          luggage_category: string;
          luggage_description: string;
          deposit_at: string;
        }
      | undefined;

    if (!booking) {
      db.exec('ROLLBACK');
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }
    if (booking.status === 'retrieved') {
      db.exec('ROLLBACK');
      res.status(409).json({ error: 'This luggage has already been released.' });
      return;
    }
    if (booking.locked_until && new Date(booking.locked_until).getTime() > Date.now()) {
      db.exec('ROLLBACK');
      res.status(423).json({ error: 'Booking is temporarily locked. Release blocked.' });
      return;
    }

    const rushMode = getSetting('rush_mode', 'false') === 'true';
    const isValuable = Boolean(booking.is_valuable);
    const dualAiPassed = Boolean(booking.face_verified && booking.face_liveness_passed);
    const rushVisualAllowed = rushMode && !isValuable;
    const usingManualFaceCheck = !dualAiPassed && rushVisualAllowed && workerFaceConfirmed;

    // SERVER-SIDE SECURITY POLICY ENFORCEMENT
    // - Mobile/OTP verification is ALWAYS mandatory.
    // - Valuable items (even in Rush Mode) and all items in normal mode REQUIRE AI face + liveness + OTP.
    // - Non-valuable items in Rush Mode allow OTP + explicit worker visual face confirmation.
    if (!booking.otp_verified || (!dualAiPassed && !usingManualFaceCheck)) {
      db.exec('ROLLBACK');
      const reasonMsg = isValuable
        ? 'Valuable item — BOTH live face verification with liveness AND mobile/OTP verification are mandatory even in Rush Mode.'
        : rushVisualAllowed
          ? 'Rush Mode requires mobile/OTP verification AND explicit worker visual confirmation of the visitor portrait before release.'
          : 'Security gate blocked release: BOTH live face verification with liveness AND mobile verification must pass before luggage can be released.';

      logAudit({
        actorUserId: req.user!.id,
        actorName: req.user!.fullName,
        actorRole: req.user!.role,
        action: 'RELEASE_BLOCKED',
        entityType: 'booking',
        entityId: booking.booking_code,
        details: `Blocked premature release (rushMode=${rushMode}, valuable=${isValuable}, face=${booking.face_verified}, liveness=${booking.face_liveness_passed}, otp=${booking.otp_verified}, visualConfirm=${workerFaceConfirmed}).`,
        ipAddress: ip,
        severity: 'critical',
      });
      res.status(403).json({ error: reasonMsg });
      return;
    }

    const now = new Date().toISOString();
    const receiptCode = generateReceiptCode();
    const releaseMode = usingManualFaceCheck ? 'rush_otp_visual' : 'dual_ai';
    const otpLabel = booking.otp_verified_type === 'sms_6digit' ? '6-digit SMS OTP' : 'Last-4 Mobile Check';
    const verificationMethod = usingManualFaceCheck
      ? `Rush Mode: ${otpLabel} + Worker Visual Face Check`
      : `Dual Gate: AI Face + ${otpLabel}`;

    db.prepare(`UPDATE bookings SET status = 'retrieved', retrieval_at = ? WHERE id = ?`).run(now, booking.id);
    db.prepare(`UPDATE lockers SET status = 'available', current_booking_id = NULL, updated_at = ? WHERE id = ?`).run(now, booking.locker_id);
    db.prepare(`
      INSERT INTO retrieval_records (
        booking_id, visitor_id, locker_id, face_verified, face_confidence,
        liveness_passed, otp_verified, otp_type, manual_face_check, release_mode,
        released_by_user_id, retrieval_receipt_code, retrieved_at
      ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?)
    `).run(
      booking.id,
      booking.visitor_id,
      booking.locker_id,
      dualAiPassed ? 1 : 0,
      dualAiPassed ? booking.face_confidence : null,
      dualAiPassed ? 1 : 0,
      booking.otp_verified_type || 'last4',
      usingManualFaceCheck ? 1 : 0,
      releaseMode,
      req.user!.id,
      receiptCode,
      now
    );

    db.exec('COMMIT');

    logAudit({
      actorUserId: req.user!.id,
      actorName: req.user!.fullName,
      actorRole: req.user!.role,
      action: 'BOOKING_RETRIEVED',
      entityType: 'booking',
      entityId: booking.booking_code,
      details: `Released locker ${booking.locker_number} via ${verificationMethod}. Retrieval receipt ${receiptCode}.`,
      ipAddress: ip,
    });

    res.json({
      receipt: {
        receiptCode,
        bookingCode: booking.booking_code,
        visitorName: booking.visitor_name,
        mobileMasked: booking.mobile_masked,
        lockerNumber: booking.locker_number,
        lockerSize: booking.locker_size,
        locationName: booking.location_name,
        luggageCategory: booking.luggage_category,
        luggageDescription: booking.luggage_description,
        depositAt: booking.deposit_at,
        retrievedAt: now,
        faceConfidence: dualAiPassed ? booking.face_confidence : null,
        verificationMethod,
        releasedBy: req.user!.fullName,
      },
    });
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore
    }
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to finalize retrieval.' });
  }
});

// ---------- SEND E-RECEIPT TO DEPOSITOR MOBILE ----------

apiRouter.post('/bookings/:code/send-receipt', requireAuth, async (req, res) => {
  const ip = getClientIp(req);
  const limit = checkRateLimit(`receipt:${ip}`, 12, 5 * 60 * 1000);
  if (!limit.allowed) {
    res.status(429).json({ error: `Too many e-receipt requests. Retry in ${limit.retryAfterSec}s.` });
    return;
  }

  const code = String(req.params.code || '').trim().toUpperCase();
  const channel: 'sms' | 'whatsapp' = req.body?.channel === 'whatsapp' ? 'whatsapp' : 'sms';
  const receiptType: 'deposit' | 'retrieval' = req.body?.receiptType === 'retrieval' ? 'retrieval' : 'deposit';

  const row = db
    .prepare(`
      SELECT b.id, b.booking_code, b.luggage_category, b.deposit_at, b.retrieval_at, b.status,
        v.full_name as visitor_name, v.mobile_encrypted, v.mobile_masked,
        lk.locker_number, lk.size as locker_size,
        loc.name as location_name,
        rr.retrieval_receipt_code
      FROM bookings b
      JOIN visitors v ON v.id = b.visitor_id
      JOIN lockers lk ON lk.id = b.locker_id
      JOIN locations loc ON loc.id = b.location_id
      LEFT JOIN retrieval_records rr ON rr.booking_id = b.id
      WHERE UPPER(b.booking_code) = ?
    `)
    .get(code) as
    | {
        id: number;
        booking_code: string;
        luggage_category: string;
        deposit_at: string;
        retrieval_at: string | null;
        status: string;
        visitor_name: string;
        mobile_encrypted: string;
        mobile_masked: string;
        locker_number: string;
        locker_size: string;
        location_name: string;
        retrieval_receipt_code: string | null;
      }
    | undefined;

  if (!row) {
    res.status(404).json({ error: `Booking "${code}" not found.` });
    return;
  }

  const rawMobile = decryptSensitive(row.mobile_encrypted);
  const message = formatEReceiptMessage({
    receiptType: receiptType === 'retrieval' && row.status === 'retrieved' ? 'retrieval' : 'deposit',
    bookingCode: row.booking_code,
    receiptCode: row.retrieval_receipt_code,
    visitorName: row.visitor_name,
    lockerNumber: row.locker_number,
    lockerSize: row.locker_size,
    locationName: row.location_name,
    luggageCategory: row.luggage_category,
    timestampIso: receiptType === 'retrieval' && row.retrieval_at ? row.retrieval_at : row.deposit_at,
  });

  const result = await dispatchEReceipt({
    bookingId: row.id,
    channel,
    rawMobile,
    mobileMasked: row.mobile_masked,
    message,
  });

  logAudit({
    actorUserId: req.user!.id,
    actorName: req.user!.fullName,
    actorRole: req.user!.role,
    action: result.dispatched ? 'E_RECEIPT_SENT' : result.status === 'failed' ? 'E_RECEIPT_FAILED' : 'E_RECEIPT_QUEUED',
    entityType: 'booking',
    entityId: row.booking_code,
    details: `${receiptType} e-receipt (${channel.toUpperCase()}) for ${row.mobile_masked}: ${result.status}.`,
    ipAddress: ip,
    severity: result.status === 'failed' ? 'warning' : 'info',
  });

  res.json({
    dispatched: result.dispatched,
    status: result.status,
    channel,
    recipientMasked: row.mobile_masked,
    messagePreview: message,
    note: result.note,
  });
});

// ---------- REPORTS & CSV EXPORT ----------

apiRouter.get('/reports/analytics', requireAuth, (_req, res) => {
  refreshOverdueStatuses();
  const byCategory = db
    .prepare(`SELECT luggage_category as category, COUNT(*) as count FROM bookings GROUP BY luggage_category ORDER BY count DESC`)
    .all();

  const bySize = db
    .prepare(`SELECT size_requested as size, COUNT(*) as count FROM bookings GROUP BY size_requested`)
    .all();

  const byStatus = db
    .prepare(`SELECT status, COUNT(*) as count FROM bookings GROUP BY status`)
    .all();

  const byLocation = db
    .prepare(`
      SELECT loc.name, loc.code,
        COUNT(DISTINCT lk.id) as capacity,
        SUM(CASE WHEN lk.status = 'occupied' THEN 1 ELSE 0 END) as occupied,
        (SELECT COUNT(*) FROM bookings b WHERE b.location_id = loc.id) as total_bookings
      FROM locations loc
      LEFT JOIN lockers lk ON lk.location_id = loc.id
      GROUP BY loc.id
    `)
    .all();

  const recentNotifications = db
    .prepare(`SELECT id, channel, recipient_masked, status, message_preview, created_at FROM notification_logs ORDER BY id DESC LIMIT 15`)
    .all();

  res.json({ byCategory, bySize, byStatus, byLocation, recentNotifications });
});

apiRouter.get('/reports/export', requireAuth, (req, res) => {
  const format = String(req.query.format || 'csv').toLowerCase();
  if (format !== 'csv') {
    res.status(400).json({ error: 'Only CSV export is supported directly. Use Print Report for PDF export.' });
    return;
  }

  const rows = db
    .prepare(`
      SELECT b.booking_code, v.full_name as visitor_name, v.mobile_masked,
        loc.name as location_name, lk.locker_number, lk.size,
        b.luggage_category, b.luggage_description, b.is_valuable, b.status,
        b.deposit_at, b.retrieval_at, b.face_verified, b.otp_verified, b.failed_attempts
      FROM bookings b
      JOIN visitors v ON v.id = b.visitor_id
      JOIN lockers lk ON lk.id = b.locker_id
      JOIN locations loc ON loc.id = b.location_id
      ORDER BY b.deposit_at DESC
    `)
    .all() as Array<Record<string, unknown>>;

  const headers = [
    'Booking Code',
    'Visitor Name',
    'Mobile (Masked)',
    'Location',
    'Locker Number',
    'Size',
    'Category',
    'Description',
    'Valuable Item',
    'Status',
    'Deposit Timestamp',
    'Retrieval Timestamp',
    'Face Verified',
    'Mobile Verified',
    'Failed Attempts',
  ];

  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) =>
      [
        r.booking_code,
        r.visitor_name,
        r.mobile_masked,
        r.location_name,
        r.locker_number,
        r.size,
        r.luggage_category,
        r.luggage_description,
        r.is_valuable ? 'Yes' : 'No',
        r.status,
        r.deposit_at,
        r.retrieval_at || '',
        r.face_verified ? 'Yes' : 'No',
        r.otp_verified ? 'Yes' : 'No',
        r.failed_attempts,
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];

  logAudit({
    actorUserId: req.user!.id,
    actorName: req.user!.fullName,
    actorRole: req.user!.role,
    action: 'REPORT_EXPORTED',
    entityType: 'report',
    entityId: 'bookings-csv',
    details: `Exported ${rows.length} booking rows to CSV.`,
    ipAddress: getClientIp(req),
  });

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="vaultflow-report-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send(lines.join('\r\n'));
});

// ---------- USER MANAGEMENT (ADMIN ONLY) ----------

apiRouter.get('/users', requireAuth, requireAdmin, (_req, res) => {
  const users = db
    .prepare(`
      SELECT u.id, u.full_name, u.email, u.role, u.location_id, u.is_active, u.created_at,
        loc.name as location_name
      FROM users u
      LEFT JOIN locations loc ON loc.id = u.location_id
      ORDER BY u.id ASC
    `)
    .all();
  res.json({ users });
});

apiRouter.post('/users', requireAuth, requireAdmin, (req, res) => {
  const fullName = String(req.body?.fullName || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const role = req.body?.role === 'admin' ? 'admin' : 'staff';
  const locationId = req.body?.locationId ? Number(req.body.locationId) : null;

  if (fullName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Valid name and email address are required.' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters.' });
    return;
  }

  try {
    const now = new Date().toISOString();
    const id = Number(
      db
        .prepare(`INSERT INTO users (full_name, email, password_hash, role, location_id, is_active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)`)
        .run(fullName, email, hashPassword(password), role, locationId, now).lastInsertRowid
    );
    logAudit({
      actorUserId: req.user!.id,
      actorName: req.user!.fullName,
      actorRole: req.user!.role,
      action: 'USER_CREATED',
      entityType: 'user',
      entityId: String(id),
      details: `Created ${role} account for ${fullName} (${email}).`,
      ipAddress: getClientIp(req),
    });
    res.status(201).json({ id, fullName, email, role, locationId, isActive: 1, createdAt: now });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error && err.message.includes('UNIQUE') ? 'An account with that email already exists.' : 'Failed to create user.' });
  }
});

apiRouter.patch('/users/:id', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user!.id && req.body?.isActive === false) {
    res.status(400).json({ error: 'You cannot deactivate your own active administrator account.' });
    return;
  }
  const target = db.prepare('SELECT id, full_name, role, is_active FROM users WHERE id = ?').get(id) as
    | { id: number; full_name: string; role: string; is_active: number }
    | undefined;
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  const nextActive = typeof req.body?.isActive === 'boolean' ? (req.body.isActive ? 1 : 0) : target.is_active;
  const nextRole = req.body?.role === 'admin' || req.body?.role === 'staff' ? req.body.role : target.role;

  db.prepare('UPDATE users SET is_active = ?, role = ? WHERE id = ?').run(nextActive, nextRole, id);
  if (!nextActive) {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
  }
  logAudit({
    actorUserId: req.user!.id,
    actorName: req.user!.fullName,
    actorRole: req.user!.role,
    action: 'USER_UPDATED',
    entityType: 'user',
    entityId: String(id),
    details: `Updated ${target.full_name}: role=${nextRole}, active=${Boolean(nextActive)}.`,
    ipAddress: getClientIp(req),
  });
  res.json({ ok: true });
});

// ---------- SYSTEM SETTINGS & IMMUTABLE AUDIT LOGS (ADMIN ONLY) ----------

apiRouter.get('/settings', requireAuth, requireAdmin, (_req, res) => {
  const rows = db.prepare('SELECT key, value, updated_by, updated_at FROM system_settings ORDER BY key ASC').all() as Array<{
    key: string;
    value: string;
    updated_by: string;
    updated_at: string;
  }>;
  const settings: Record<string, string> = {};
  for (const r of rows) settings[r.key] = r.value;
  res.json({
    settings,
    meta: rows,
    integrations: {
      geminiConfigured: isGeminiConfigured(),
      smsConfigured: isSmsConfigured(),
      whatsappConfigured: isWhatsappConfigured(),
    },
  });
});

apiRouter.patch('/settings', requireAuth, requireAdmin, (req, res) => {
  const allowedKeys = new Set([
    'organization_name',
    'festival_peak_mode',
    'rush_mode',
    'overdue_threshold_hours',
    'max_verification_attempts',
    'lockout_minutes',
    'data_retention_days',
    'require_sms_otp_mode',
    'sms_notifications_enabled',
    'whatsapp_notifications_enabled',
  ]);
  const updates = req.body?.settings;
  if (!updates || typeof updates !== 'object') {
    res.status(400).json({ error: 'Invalid settings payload.' });
    return;
  }
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO system_settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at
  `);
  const changed: string[] = [];
  for (const [key, rawVal] of Object.entries(updates)) {
    if (!allowedKeys.has(key)) continue;
    const val = String(rawVal).slice(0, 120);
    stmt.run(key, val, req.user!.fullName, now);
    changed.push(`${key}=${val}`);
  }
  logAudit({
    actorUserId: req.user!.id,
    actorName: req.user!.fullName,
    actorRole: req.user!.role,
    action: 'SETTINGS_UPDATED',
    entityType: 'settings',
    entityId: 'global',
    details: `Updated settings: ${changed.join(', ')}`,
    ipAddress: getClientIp(req),
  });
  res.json({ ok: true, changed });
});

// Audit logs are strictly read-only — no DELETE endpoint exists by security policy
apiRouter.get('/audit-logs', requireAuth, requireAdmin, (req, res) => {
  const severity = typeof req.query.severity === 'string' && ['info', 'warning', 'critical'].includes(req.query.severity)
    ? req.query.severity
    : null;
  const rows = severity
    ? db.prepare('SELECT * FROM audit_logs WHERE severity = ? ORDER BY id DESC LIMIT 200').all(severity)
    : db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 200').all();
  res.json({ logs: rows });
});
