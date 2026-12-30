import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// Session signing secret: uses env var or strong ephemeral in-memory random bytes.
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

// Encryption key for sensitive fields in transit/storage (32 bytes).
const RAW_ENC_KEY = process.env.VAULTFLOW_ENCRYPTION_KEY;
const ENCRYPTION_KEY =
  RAW_ENC_KEY && /^[0-9a-fA-F]{64}$/.test(RAW_ENC_KEY)
    ? Buffer.from(RAW_ENC_KEY, 'hex')
    : crypto.createHash('sha256').update(`vaultflow-mem:${SESSION_SECRET}`).digest();

export const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
export const FACE_UPLOADS_DIR = path.resolve(UPLOADS_DIR, 'faces');
export const LUGGAGE_UPLOADS_DIR = path.resolve(UPLOADS_DIR, 'luggage');

export function ensureDirectories() {
  for (const dir of [UPLOADS_DIR, FACE_UPLOADS_DIR, LUGGAGE_UPLOADS_DIR, path.resolve(process.cwd(), 'database')]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  if (!salt || !originalHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const original = Buffer.from(originalHex, 'hex');
    if (derived.length !== original.length) return false;
    return crypto.timingSafeEqual(derived, original);
  } catch {
    return false;
  }
}

export function hashSecretCode(value: string): string {
  const salt = crypto.randomBytes(12).toString('hex');
  const derived = crypto.scryptSync(value, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

export function verifySecretCode(value: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  if (!salt || !originalHex) return false;
  try {
    const derived = crypto.scryptSync(value, salt, 32);
    const original = Buffer.from(originalHex, 'hex');
    if (derived.length !== original.length) return false;
    return crypto.timingSafeEqual(derived, original);
  } catch {
    return false;
  }
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function encryptSensitive(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', ENCRYPTION_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSensitive(ciphertext: string): string | null {
  try {
    const parts = ciphertext.split(':');
    if (parts.length !== 3) return null;
    const [ivHex, tagHex, dataHex] = parts;
    const decipher = crypto.createDecipheriv('aes-256-gcm', ENCRYPTION_KEY, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export function maskMobileNumber(mobile: string): string {
  const digits = mobile.replace(/\D/g, '');
  if (digits.length < 4) return '••••';
  const last4 = digits.slice(-4);
  const maskedLen = Math.max(4, digits.length - 4);
  return `${'•'.repeat(maskedLen)}${last4}`.replace(/(.{4})/g, '$1 ').trim();
}

export function normalizeMobile(mobile: string): string {
  return mobile.replace(/\D/g, '');
}

export function generateSessionToken(): { token: string; tokenHash: string } {
  const raw = crypto.randomBytes(32).toString('hex');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(raw).digest('hex').slice(0, 24);
  const token = `vf_${raw}.${sig}`;
  return { token, tokenHash: sha256Hex(token) };
}

export function verifySessionTokenFormat(token: string): boolean {
  if (!token.startsWith('vf_')) return false;
  const body = token.slice(3);
  const parts = body.split('.');
  if (parts.length !== 2) return false;
  const [raw, sig] = parts;
  if (!raw || !sig) return false;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(raw).digest('hex').slice(0, 24);
  try {
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function generateBookingCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let rand = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) {
    rand += alphabet[bytes[i] % alphabet.length];
  }
  const datePart = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  return `VF-${datePart}-${rand}`;
}

export function generateReceiptCode(): string {
  return `RC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

export function generateSixDigitOtp(): string {
  return String(crypto.randomInt(100000, 999999));
}

const ALLOWED_IMAGE_MIMES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export function parseDataUrlImage(dataUrl: string): { buffer: Buffer; mimeType: string; ext: string } {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
    throw new Error('Invalid image format. Please capture or upload a JPEG, PNG, or WebP image.');
  }
  const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    throw new Error('Unsupported image MIME type. Use JPEG, PNG, or WebP.');
  }
  const rawMime = match[1].toLowerCase();
  const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  const ext = ALLOWED_IMAGE_MIMES[rawMime];
  if (!ext) {
    throw new Error('Unsupported image file type.');
  }
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length < 100) {
    throw new Error('Captured image appears empty or corrupted.');
  }
  if (buffer.length > 5 * 1024 * 1024) {
    throw new Error('Image exceeds the 5 MB upload limit.');
  }
  return { buffer, mimeType, ext };
}

export function saveSecureUpload(
  category: 'faces' | 'luggage',
  dataUrl: string
): { filename: string; relativePath: string; mimeType: string; sha256: string } {
  ensureDirectories();
  const { buffer, mimeType, ext } = parseDataUrlImage(dataUrl);
  const baseDir = category === 'faces' ? FACE_UPLOADS_DIR : LUGGAGE_UPLOADS_DIR;
  const filename = `${category}_${Date.now()}_${crypto.randomBytes(8).toString('hex')}.${ext}`;
  const resolved = path.resolve(baseDir, filename);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Invalid file destination path.');
  }
  fs.writeFileSync(resolved, buffer, { mode: 0o600 });
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  return {
    filename,
    relativePath: `${category}/${filename}`,
    mimeType,
    sha256,
  };
}

export function readSecureUpload(category: 'faces' | 'luggage', filename: string): { buffer: Buffer; mimeType: string } | null {
  if (!/^[a-z0-9_]+\.(jpg|png|webp)$/i.test(filename)) {
    return null;
  }
  const baseDir = category === 'faces' ? FACE_UPLOADS_DIR : LUGGAGE_UPLOADS_DIR;
  const resolved = path.resolve(baseDir, filename);
  if (!resolved.startsWith(baseDir + path.sep)) {
    return null;
  }
  if (!fs.existsSync(resolved)) {
    return null;
  }
  const ext = path.extname(resolved).toLowerCase();
  const mimeType = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  return { buffer: fs.readFileSync(resolved), mimeType };
}

export function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const sanitized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${sanitized.replace(/"/g, '""')}"`;
}

// Simple sliding-window in-memory rate limiter
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(key: string, maxRequests: number, windowMs: number): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const entry = rateBuckets.get(key);
  if (!entry || now > entry.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }
  if (entry.count >= maxRequests) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
  }
  entry.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}
