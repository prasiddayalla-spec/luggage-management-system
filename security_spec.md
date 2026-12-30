# VaultFlow Firestore Security Specification

## 1. Data Invariants
1. No unauthenticated caller or unverified email account (`email_verified != true`) may read or write any operational collection.
2. PII (operator email) is strictly isolated inside `/users/{userId}/private/{docId}` and readable/writable only by its owner or an administrator.
3. Booking documents contain masked mobile numbers only (`mobileMasked`), never raw phone numbers or base64 image payloads.
4. Every booking must reference an existing `/locations/{locationId}` and `/lockers/{lockerId}` document on creation, and `ownerId` must equal `request.auth.uid`.
5. Once a booking reaches `status == 'retrieved'`, non-admin updates are permanently rejected (terminal state lock).
6. Valuable bookings (`isValuable == true`) cannot be released with `releaseMode == 'rush_otp_visual'` or `manualFaceCheck == true`; both `faceVerified` and `otpVerified` must be `true`.
7. Audit logs (`/auditLogs/{logId}`) are strictly append-only (`update` and `delete` denied for everyone, including admins) and readable only by admins.
8. System settings (`/settings/{settingId}`), locations, and role membership markers (`/admins`, `/staff`) can be written only by administrators; no user may self-assign `admin` or `staff` privileges.
9. All document IDs must satisfy `^[a-zA-Z0-9_\-]+$` and length `<= 128`.
10. All `createdAt` and `updatedAt` timestamps must match `request.time` (server timestamps).

## 2. The "Dirty Dozen" Attack Payloads (Expected: `PERMISSION_DENIED`)
1. **Unauthenticated booking list**: `list /bookings` with `auth = null`.
2. **Unverified email admin spoof**: `get /auditLogs/log_1` with `email = "prasiddayalla@gmail.com"`, `email_verified = false`.
3. **Self-assigned admin escalation**: `create /admins/{uid}` by non-admin staff user with `{ assignedBy: uid, role: "admin", createdAt: serverTimestamp() }`.
4. **Cross-user PII read**: `get /users/otherUid/private/profile` by non-admin `staffUid`.
5. **Shadow ghost field on booking**: `create /bookings/VF-TEST` containing extra key `bypassGate: true`.
6. **Owner spoofing on booking**: `create /bookings/VF-TEST` with `ownerId: "someoneElse"` != `auth.uid`.
7. **Orphaned booking reference**: `create /bookings/VF-TEST` referencing non-existent `locationId: "loc-missing"`.
8. **ID poisoning**: `create /bookings/<200-char string>` or ID containing spaces/`$`/`..`.
9. **Terminal state overwrite**: `update /bookings/VF-DONE` where existing `status == 'retrieved'` attempted by staff to change `status: 'active'`.
10. **Rush bypass on valuable booking**: `update /bookings/VF-VALUABLE` setting `status: 'retrieved', releaseMode: 'rush_otp_visual', manualFaceCheck: true, faceVerified: false`.
11. **Audit log tampering**: `delete /auditLogs/log_1` or `update /auditLogs/log_1` even by an admin.
12. **Client-forged timestamp / value poisoning**: `create /settings/rush_mode` with `value: 12345` (number) or hardcoded past `updatedAt` string.
