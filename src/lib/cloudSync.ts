import {
  collection,
  doc,
  getCountFromServer,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  sanitizeCode,
  sanitizeId,
} from './firebase';
import { apiFetch } from './api';
import type { BookingRecord, LocationItem, LockerItem } from '../types';

export interface CloudSyncSummary {
  locationsSynced: number;
  lockersSynced: number;
  bookingsSynced: number;
  settingsSynced: number;
}

export async function fetchCloudCounts(): Promise<{
  locations: number;
  lockers: number;
  bookings: number;
}> {
  if (!auth.currentUser?.emailVerified) {
    return { locations: 0, lockers: 0, bookings: 0 };
  }
  try {
    const [locSnap, lkSnap, bkSnap] = await Promise.all([
      getCountFromServer(query(collection(db, 'locations'), where('code', '!=', ''), limit(200))),
      getCountFromServer(
        query(collection(db, 'lockers'), where('status', 'in', ['available', 'occupied', 'maintenance']), limit(500))
      ),
      getCountFromServer(
        query(collection(db, 'bookings'), where('status', 'in', ['active', 'overdue', 'retrieved']), limit(500))
      ),
    ]);
    return {
      locations: locSnap.data().count,
      lockers: lkSnap.data().count,
      bookings: bkSnap.data().count,
    };
  } catch {
    return { locations: 0, lockers: 0, bookings: 0 };
  }
}

export async function fetchCloudBookings(maxRows = 50): Promise<Record<string, unknown>[]> {
  if (!auth.currentUser?.emailVerified) return [];
  const path = 'bookings';
  try {
    const q = query(
      collection(db, path),
      where('status', 'in', ['active', 'overdue', 'retrieved']),
      limit(Math.min(maxRows, 100))
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function syncSnapshotToFirestore(): Promise<CloudSyncSummary> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Sign in with a verified Google admin account before syncing to the cloud database.');
  }
  const uid = sanitizeId(user.uid);

  const [locRes, lkRes, bkRes, setRes] = await Promise.all([
    apiFetch<{ locations: LocationItem[] }>('/api/locations'),
    apiFetch<{ lockers: LockerItem[] }>('/api/lockers'),
    apiFetch<{ bookings: BookingRecord[] }>('/api/bookings'),
    apiFetch<{ settings: Record<string, string> }>('/api/settings'),
  ]);

  // 1. Sync locations first (required parent references for lockers & bookings)
  const locBatch = writeBatch(db);
  for (const loc of locRes.locations.slice(0, 50)) {
    const locId = sanitizeId(`loc-${loc.id}`);
    locBatch.set(doc(db, 'locations', locId), {
      code: sanitizeCode(loc.code, 16),
      name: String(loc.name || 'Counter').slice(0, 120),
      venueType: String(loc.venue_type || 'Public Venue').slice(0, 60),
      peakMode: Boolean(loc.peak_mode),
      overdueHours: Math.min(Math.max(Number(loc.overdue_hours) || 12, 1), 168),
      totalCapacity: Math.min(Math.max(Number(loc.locker_count) || 0, 0), 10000),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await locBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'locations');
  }

  // 2. Sync lockers (100 bays fit cleanly in a single Firestore batch)
  const lkBatch = writeBatch(db);
  for (const lk of lkRes.lockers.slice(0, 200)) {
    const lkId = sanitizeId(`lk-${lk.id}`);
    const locId = sanitizeId(`loc-${lk.location_id}`);
    lkBatch.set(doc(db, 'lockers', lkId), {
      locationId: locId,
      lockerNumber: sanitizeCode(lk.locker_number, 24),
      size: lk.size === 'Small' || lk.size === 'Large' ? lk.size : 'Medium',
      status: lk.status === 'occupied' || lk.status === 'maintenance' ? lk.status : 'available',
      currentBookingCode: String(lk.booking_code || '').slice(0, 32),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await lkBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'lockers');
  }

  // 3. Sync operational settings
  const settingsBatch = writeBatch(db);
  const settingKeys = [
    'organization_name',
    'festival_peak_mode',
    'rush_mode',
    'overdue_threshold_hours',
    'max_verification_attempts',
    'lockout_minutes',
    'data_retention_days',
    'sms_notifications_enabled',
    'whatsapp_notifications_enabled',
  ];
  let settingsSynced = 0;
  for (const key of settingKeys) {
    const rawVal = setRes.settings[key];
    if (rawVal === undefined || rawVal === '') continue;
    settingsBatch.set(doc(db, 'settings', sanitizeId(key)), {
      value: String(rawVal).slice(0, 120),
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
    settingsSynced++;
  }
  if (settingsSynced > 0) {
    try {
      await settingsBatch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'settings');
    }
  }

  // 4. Sync masked booking metadata (never raw phone numbers or images)
  const lockerIdByNumber = new Map<string, { id: string; locationId: string }>();
  for (const lk of lkRes.lockers) {
    lockerIdByNumber.set(lk.locker_number, {
      id: sanitizeId(`lk-${lk.id}`),
      locationId: sanitizeId(`loc-${lk.location_id}`),
    });
  }

  let bookingsSynced = 0;
  for (const b of bkRes.bookings.slice(0, 100)) {
    const refMeta = lockerIdByNumber.get(b.locker_number);
    if (!refMeta) continue;
    const bookingId = sanitizeId(b.booking_code);
    const bkRef = doc(db, 'bookings', bookingId);
    const isValuable =
      Boolean(b.is_valuable) || b.luggage_category === 'Electronics' || b.luggage_category === 'Valuables';
    const releaseMode =
      b.status === 'retrieved'
        ? b.release_mode === 'rush_otp_visual' && !isValuable
          ? 'rush_otp_visual'
          : 'dual_ai'
        : 'pending';
    const payload = {
      bookingCode: sanitizeCode(b.booking_code, 32),
      ownerId: uid,
      locationId: refMeta.locationId,
      lockerId: refMeta.id,
      lockerNumber: String(b.locker_number).slice(0, 24),
      lockerSize: b.locker_size === 'Small' || b.locker_size === 'Large' ? b.locker_size : 'Medium',
      visitorName: String(b.visitor_name || 'Visitor').slice(0, 100),
      mobileMasked: String(b.mobile_masked || 'XXXX').slice(0, 24),
      luggageCategory: String(b.luggage_category || 'Other').slice(0, 40),
      luggageDescription: String(b.luggage_description || 'Luggage').slice(0, 300),
      isValuable,
      status: b.status === 'retrieved' || b.status === 'overdue' ? b.status : 'active',
      faceVerified: Boolean(b.face_verified),
      otpVerified: Boolean(b.otp_verified),
      manualFaceCheck: Boolean(b.manual_face_check),
      releaseMode,
    };

    try {
      await updateDoc(bkRef, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } catch {
      try {
        await setDoc(bkRef, {
          ...payload,
          status: 'active',
          faceVerified: false,
          otpVerified: false,
          manualFaceCheck: false,
          releaseMode: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (b.status !== 'active' || b.face_verified || b.otp_verified) {
          await updateDoc(bkRef, {
            status: payload.status,
            faceVerified: payload.faceVerified,
            otpVerified: payload.otpVerified,
            manualFaceCheck: payload.manualFaceCheck,
            releaseMode: payload.releaseMode,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `bookings/${bookingId}`);
      }
    }
    bookingsSynced++;
  }

  // 5. Record append-only audit log entry
  const logId = sanitizeId(`sync-${Date.now()}`);
  try {
    await setDoc(doc(db, 'auditLogs', logId), {
      actorUid: uid,
      actorRole: user.email === 'prasiddayalla@gmail.com' ? 'admin' : 'staff',
      action: 'CLOUD_SYNC_COMPLETED',
      entityType: 'database',
      entityId: 'firestore',
      details: `Synced ${locRes.locations.length} locations, ${lkRes.lockers.length} lockers, ${bookingsSynced} bookings, and ${settingsSynced} settings.`,
      severity: 'info',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `auditLogs/${logId}`);
  }

  return {
    locationsSynced: locRes.locations.length,
    lockersSynced: lkRes.lockers.length,
    bookingsSynced,
    settingsSynced,
  };
}
