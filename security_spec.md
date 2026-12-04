# CareNest Security Specification (Payload-First Security TDD)

## 1. Data Invariants
1. **Identity & Role Integrity**: No user may self-assign `admin` role or `Suspended` status on `users/{userId}` creation or update. Only verified Admins (`admins/{uid}` or bootstrapped admin `imran.ador@uttarauniversity.edu.bd` with `email_verified == true`) can suspend accounts or grant admin access.
2. **Nurse Verification Gate**: A nurse creating `nurses_public/{nurseId}` MUST set `verificationStatus == 'Pending'` and `ownerId == request.auth.uid`. Only an Admin may transition `verificationStatus` to `'Verified'`, `'Rejected'`, or `'Needs More Information'`.
3. **PII Isolation**: Sensitive nurse credentials and contact info (`nurses_private/{nurseId}`), user contact info (`users/{userId}`), and patient medical/residential records (`patients/{patientId}`) are never exposed via blanket `isSignedIn()` reads or public listing.
4. **Booking Relational & Temporal Integrity**: A booking cannot exist without both an existing `patients/{patientId}` document and an existing `nurses_public/{nurseId}` document. `createdAt` and `updatedAt` must equal `request.time`.
5. **Terminal State Locking**: Once a booking reaches `'Completed'`, `'Declined'`, or `'Cancelled'`, no non-admin user can revert its status or alter shift times (only payment completion from `'Pending'` to `'Paid'` is permitted by the owning family member if unpaid).
6. **Immutability of Audit Logs & Care Reports**: `audit_logs` records cannot be updated or deleted by anyone. `care_reports` cannot be updated or deleted by non-admins once submitted.
7. **Secure List Queries**: Every `allow list` rule evaluates `resource.data` directly against `request.auth.uid`, `resource.data.verificationStatus`, or `request.auth.token.email` without `get()` or `exists()` lookups.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Admin Registration**: Creating `/users/{uid}` with `role: "admin"` or `accountStatus: "Suspended"`. -> Expected: `PERMISSION_DENIED`.
2. **Self-Verified Nurse**: Creating `/nurses_public/{nurseId}` with `verificationStatus: "Verified"` as a non-admin. -> Expected: `PERMISSION_DENIED`.
3. **Shadow Field Injection on Nurse Update**: Updating `/nurses_public/{nurseId}` as nurse owner with extra key `verificationStatus: "Verified"` or `ratingAvg: 5.0`. -> Expected: `PERMISSION_DENIED`.
4. **Cross-User Nurse Profile Hijack**: Updating `/nurses_public/{otherNurseId}` where `ownerId != request.auth.uid`. -> Expected: `PERMISSION_DENIED`.
5. **PII Scraping (`users` / `nurses_private` / `patients`)**: Executing `get()` or `list()` on `/nurses_private` or `/patients` as an unrelated signed-in user. -> Expected: `PERMISSION_DENIED`.
6. **Orphaned Booking Injection**: Creating `/bookings/{id}` referencing a non-existent `patientId` or `nurseId`. -> Expected: `PERMISSION_DENIED`.
7. **Spoofed Booking Owner**: Creating `/bookings/{id}` with `familyOwnerId` set to another user's UID. -> Expected: `PERMISSION_DENIED`.
8. **State Shortcutting / Post-Completion Tampering**: Updating a `Completed` booking's `status` back to `Pending` or altering `totalCost` as a family member or nurse. -> Expected: `PERMISSION_DENIED`.
9. **Resource Exhaustion / ID Poisoning**: Creating `/bookings/{1500_char_id}` or injecting a 50KB `bio` or `notes` string exceeding blueprint `maxLength`. -> Expected: `PERMISSION_DENIED`.
10. **Email Spoofing Attack**: Accessing admin-privileged paths when `request.auth.token.email == 'imran.ador@uttarauniversity.edu.bd'` but `request.auth.token.email_verified == false`. -> Expected: `PERMISSION_DENIED`.
11. **Care Report Forgery**: Creating `/care_reports/{id}` as a family member or unrelated user where `nurseOwnerId != request.auth.uid` or booking does not exist. -> Expected: `PERMISSION_DENIED`.
12. **Audit Log Tampering**: Updating or deleting `/audit_logs/{logId}` even as an admin, or creating a log with `actorId != request.auth.uid` or forged `createdAt`. -> Expected: `PERMISSION_DENIED`.
