import { Timestamp } from 'firebase/firestore';

export type UserRole = 'family' | 'nurse';
export type WorkspaceMode = 'discover' | 'family' | 'nurse' | 'admin';
export type AccountStatus = 'Active' | 'Suspended';
export type VerificationStatus = 'Pending' | 'Verified' | 'Rejected' | 'Needs More Information';
export type BookingStatus =
  | 'Pending'
  | 'Accepted'
  | 'Declined'
  | 'InProgress'
  | 'Completed'
  | 'Cancelled'
  | 'ReplacementRequested';
export type PaymentStatus = 'Pending' | 'Paid' | 'Failed' | 'Refunded' | 'Partially Refunded';
export type PackageType = 'Single' | 'Weekly' | 'Monthly';
export type ComplaintStatus = 'Submitted' | 'Under Review' | 'Resolved' | 'Closed';
export type ComplaintCategory =
  | 'Misconduct'
  | 'Missed Shift'
  | 'Safety Concern'
  | 'Billing Dispute'
  | 'Platform Issue';
export type PermissionLevel = 'Care Manager' | 'View Only';

// Validation constants synchronized verbatim with firebase-blueprint.json
export const BLUEPRINT_LIMITS = {
  idRegex: /^[a-zA-Z0-9_\-]+$/,
  idMax: 128,
  displayNameMax: 100,
  emailMax: 160,
  phoneMax: 40,
  addressMax: 250,
  bioMax: 1200,
  cityMax: 80,
  serviceAreaMax: 120,
  specialitiesMax: 10,
  languagesMax: 8,
  preferredDaysMax: 7,
  certificationsMax: 10,
  notesMax: 800,
  patientNotesMax: 1200,
  medicalHistoryMax: 1500,
  conditionsMax: 15,
  medicationsMax: 20,
  allergiesMax: 15,
  prescriptionsMax: 10,
  messageBodyMax: 1500,
  reviewCommentMax: 1000,
  complaintDescMax: 2000,
};

export interface UserAccount {
  id?: string;
  uid: string;
  displayName: string;
  email: string;
  phone?: string;
  address?: string;
  role: UserRole;
  accountStatus: AccountStatus;
  photoUrl?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface NursePublicProfile {
  id?: string;
  ownerId: string;
  displayName: string;
  photoUrl?: string;
  bio?: string;
  city: string;
  serviceArea: string;
  specialities: string[];
  languages: string[];
  experienceYears: number;
  hourlyRate: number;
  minHours: number;
  additionalFeeNote?: string;
  available: boolean;
  preferredDays: string[];
  workingHoursStart: string;
  workingHoursEnd: string;
  certificationsSummary?: string[];
  verificationStatus: VerificationStatus;
  verificationNote?: string;
  accountStatus: AccountStatus;
  ratingAvg: number;
  reviewCount: number;
  completedShiftsCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface NurseDocumentItem {
  name: string;
  category: string;
  reference: string;
  uploadedAt: string;
}

export interface NursePrivateProfile {
  id?: string;
  ownerId: string;
  email: string;
  phone: string;
  residentialAddress?: string;
  dateOfBirth?: string;
  gender?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  licenseNumber: string;
  education?: string;
  documents?: NurseDocumentItem[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface MedicationScheduleItem {
  name: string;
  dosage: string;
  scheduleTime: string;
  prescribedBy?: string;
}

export interface PrescriptionAttachment {
  title: string;
  date: string;
  notes: string;
}

export interface PatientProfile {
  id?: string;
  ownerId: string;
  fullName: string;
  photoUrl?: string;
  age: number;
  gender?: string;
  address: string;
  area: string;
  city: string;
  primaryContactName: string;
  primaryContactPhone: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  preferredLanguage: string;
  carePreferences?: string;
  conditions: string[];
  medicalHistory?: string;
  medications: MedicationScheduleItem[];
  allergies: string[];
  doctorName?: string;
  doctorPhone?: string;
  generalNotes?: string;
  prescriptions?: PrescriptionAttachment[];
  consentConfirmed: boolean;
  careManagerIds: string[];
  viewerIds: string[];
  careManagerEmails: string[];
  viewerEmails: string[];
  assignedNurseIds: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Booking {
  id?: string;
  patientId: string;
  patientName: string;
  familyOwnerId: string;
  nurseId: string;
  nurseOwnerId: string;
  nurseName: string;
  date: string;
  startTime: string;
  endTime: string;
  durationHours: number;
  packageType: PackageType;
  hourlyRate: number;
  serviceFee: number;
  discountAmount: number;
  totalCost: number;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  paymentMethod?: string;
  notes?: string;
  cancellationReason?: string;
  rescheduleRequestedDate?: string;
  rescheduleRequestedStart?: string;
  rescheduleRequestedEnd?: string;
  clockInTime?: string;
  clockInMethod?: string;
  clockInGeo?: string;
  clockOutTime?: string;
  clockOutMethod?: string;
  actualMinutes?: number;
  lateFlag?: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CareReport {
  id?: string;
  bookingId: string;
  patientId: string;
  patientName: string;
  familyOwnerId: string;
  nurseOwnerId: string;
  nurseName: string;
  reportDate: string;
  generalCondition: string;
  activities: string;
  foodFluidIntake: string;
  tasksCompleted: string[];
  medicationsAdministered: string[];
  bloodPressure?: string;
  bloodGlucose?: string;
  temperature?: string;
  weight?: string;
  observationsNote?: string;
  createdAt?: Timestamp;
}

export interface BookingMessage {
  id?: string;
  bookingId: string;
  familyOwnerId: string;
  nurseOwnerId: string;
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  body: string;
  attachmentLabel?: string;
  createdAt?: Timestamp;
}

export interface NurseReview {
  id?: string;
  bookingId: string;
  nurseId: string;
  nurseOwnerId: string;
  reviewerId: string;
  reviewerName: string;
  professionalism: number;
  punctuality: number;
  communication: number;
  careQuality: number;
  overallRating: number;
  comment: string;
  moderationStatus: 'Published' | 'Flagged' | 'Removed';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Complaint {
  id?: string;
  reporterId: string;
  reporterName: string;
  reporterRole: UserRole;
  subjectUserId?: string;
  subjectName?: string;
  bookingId?: string;
  category: ComplaintCategory;
  description: string;
  evidenceSummary?: string;
  status: ComplaintStatus;
  adminResolutionNote?: string;
  escalated: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface NotificationItem {
  id?: string;
  recipientId: string;
  title: string;
  message: string;
  category: string;
  read: boolean;
  createdAt?: Timestamp;
}

export interface FamilyInvite {
  id?: string;
  patientId: string;
  patientName: string;
  ownerId: string;
  invitedEmail: string;
  permissionLevel: PermissionLevel;
  status: 'Pending' | 'Accepted' | 'Revoked';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AuditLog {
  id?: string;
  actorId: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt?: Timestamp;
}

export interface PlatformSetting {
  id?: string;
  serviceAreas: string[];
  specialities: string[];
  serviceFeePercent: number;
  cancellationPolicy: string;
  refundPolicy: string;
  announcement: string;
  updatedAt?: Timestamp;
}
