/**
 * CareNest Firestore Security Rules Test Suite (Dirty Dozen Verification)
 * Validates that adversarial payloads targeting Identity, Integrity, and State
 * fail under the Eight Pillars ruleset in firestore.rules.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  collection: string;
  operation: 'create' | 'update' | 'get' | 'list' | 'delete';
  expectedResult: 'PERMISSION_DENIED';
  rationale: string;
}

export const DIRTY_DOZEN_TESTS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Self-Admin Registration',
    collection: 'users/{uid}',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    rationale: 'isValidUserAccount restricts role to [family, nurse] and requires accountStatus == Active.'
  },
  {
    id: 2,
    name: 'Self-Verified Nurse',
    collection: 'nurses_public/{nurseId}',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    rationale: 'Non-admin nurse creation enforces verificationStatus == Pending.'
  },
  {
    id: 3,
    name: 'Shadow Field Injection on Nurse Update',
    collection: 'nurses_public/{nurseId}',
    operation: 'update',
    expectedResult: 'PERMISSION_DENIED',
    rationale: 'affectedKeys().hasOnly(...) blocks verificationStatus, accountStatus, ratingAvg, reviewCount.'
  },
  {
    id: 4,
    name: 'Cross-User Nurse Profile Hijack',
    collection: 'nurses_public/{otherNurseId}',
    operation: 'update',
    expectedResult: 'PERMISSION_DENIED',
    rationale: 'existing().ownerId == request.auth.uid blocks edits by other users.'
  },
  {
    id: 5,
    name: 'PII Scraping',
    collection: 'nurses_private / patients',
    operation: 'list',
    expectedResult: 'PERMISSION_DENIED',
    rationale: 'allow list requires resource.data.ownerId == request.auth.uid or authorized relation.'
  },
  {
    id: 6,
    name: 'Orphaned Booking Injection',
    collection: 'bookings/{id}',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    rationale: 'exists() enforces both patientId and nurseId exist before booking creation.'
  },
  {
    id: 7,
    name: 'Spoofed Booking Owner',
    collection: 'bookings/{id}',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    rationale: 'Requires familyOwnerId == request.auth.uid or verified careManager email on patient.'
  },
  {
    id: 8,
    name: 'State Shortcutting / Post-Completion Tampering',
    collection: 'bookings/{id}',
    operation: 'update',
    expectedResult: 'PERMISSION_DENIED',
    rationale: 'Terminal states [Completed, Declined, Cancelled] lock status changes for non-admins.'
  },
  {
    id: 9,
    name: 'Resource Exhaustion / ID Poisoning',
    collection: 'bookings/{1500_char_id}',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    rationale: 'isValidId() caps IDs at 128 chars matching ^[a-zA-Z0-9_\\-]+$; all strings have max bounds.'
  },
  {
    id: 10,
    name: 'Email Spoofing Attack',
    collection: 'admins / audit_logs',
    operation: 'get',
    expectedResult: 'PERMISSION_DENIED',
    rationale: 'isBootstrapAdmin() mandates request.auth.token.email_verified == true.'
  },
  {
    id: 11,
    name: 'Care Report Forgery',
    collection: 'care_reports/{id}',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    rationale: 'Verifies nurseOwnerId == request.auth.uid and matches existing booking nurseOwnerId.'
  },
  {
    id: 12,
    name: 'Audit Log Tampering',
    collection: 'audit_logs/{logId}',
    operation: 'delete',
    expectedResult: 'PERMISSION_DENIED',
    rationale: 'allow update, delete: if false; enforces strict immutability.'
  }
];
