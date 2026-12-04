import { doc, getDoc, writeBatch, serverTimestamp } from 'firebase/firestore';
import { db, auth } from './firebase';
import { NursePublicProfile, PlatformSetting } from '../types/carenest';

export const HERO_IMAGE_PATH = '/src/assets/images/hero_carenest_home_1796382151119.jpg';
export const COMPANION_IMAGE_PATH = '/src/assets/images/patient_care_companion_1796382152672.jpg';

export const DEFAULT_PLATFORM_SETTINGS: Omit<PlatformSetting, 'updatedAt'> = {
  id: 'default',
  serviceAreas: [
    'Uttara & North Dhaka',
    'Gulshan & Banani',
    'Dhanmondi & Lalmatia',
    'Bashundhara R/A',
    'Mirpur & Pallabi',
    'Motijheel & Ramna',
  ],
  specialities: [
    'Elderly Care',
    'Dementia & Alzheimer Care',
    'Post-Operative Support',
    'Mobility Assistance',
    'Medication & Diabetes Support',
    'Cardiac & Stroke Recovery',
    'Palliative Comfort Care',
  ],
  serviceFeePercent: 8,
  cancellationPolicy:
    'Free cancellation up to 12 hours before shift start. Cancellations within 12 hours incur a 25% scheduling protection fee.',
  refundPolicy:
    'Approved refunds for cancelled shifts or verified missed check-ins are processed within 3-5 business days.',
  announcement:
    'All CareNest nurses undergo license and identity document verification before appearing in family search.',
};

export const STARTER_PUBLIC_NURSES: (Omit<NursePublicProfile, 'createdAt' | 'updatedAt'> & {
  id: string;
})[] = [
  {
    id: 'nurse_elena_rostova',
    ownerId: 'starter_elena_rostova',
    displayName: 'Elena Rostova, RN',
    photoUrl: '/src/assets/images/nurse_portrait_elena_1796382151584.jpg',
    bio: 'Registered nurse with 9 years of geriatric and post-surgical recovery experience. Focused on calm medication adherence, wound dressing coordination, and gentle daily mobility routines.',
    city: 'Dhaka',
    serviceArea: 'Gulshan & Banani',
    specialities: ['Elderly Care', 'Post-Operative Support', 'Medication & Diabetes Support'],
    languages: ['English', 'Bengali', 'Russian'],
    experienceYears: 9,
    hourlyRate: 38,
    minHours: 4,
    additionalFeeNote: 'Overnight holiday differential +$5/hr when requested.',
    available: true,
    preferredDays: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu'],
    workingHoursStart: '07:00',
    workingHoursEnd: '19:00',
    certificationsSummary: ['B.Sc. Nursing (BNMC Registered)', 'BLS & CPR Certified', 'Post-Op Wound Care'],
    verificationStatus: 'Verified',
    verificationNote: 'Identity and nursing license verified by CareNest Oversight.',
    accountStatus: 'Active',
    ratingAvg: 4.9,
    reviewCount: 28,
    completedShiftsCount: 142,
  },
  {
    id: 'nurse_marcus_vance',
    ownerId: 'starter_marcus_vance',
    displayName: 'Marcus Vance, RN',
    photoUrl: '/src/assets/images/nurse_portrait_marcus_1796382150881.jpg',
    bio: 'Senior geriatric specialist with 12 years supporting stroke recovery, safe patient transfers, and home rehabilitation exercises alongside family caregivers.',
    city: 'Dhaka',
    serviceArea: 'Uttara & North Dhaka',
    specialities: ['Mobility Assistance', 'Cardiac & Stroke Recovery', 'Elderly Care'],
    languages: ['English', 'Bengali'],
    experienceYears: 12,
    hourlyRate: 44,
    minHours: 4,
    additionalFeeNote: 'No extra travel fee within Uttara Sectors 1–14.',
    available: true,
    preferredDays: ['Sat', 'Sun', 'Mon', 'Wed', 'Thu'],
    workingHoursStart: '08:00',
    workingHoursEnd: '20:00',
    certificationsSummary: ['Geriatric Nursing Diploma', 'Safe Patient Handling', 'ACLS Certified'],
    verificationStatus: 'Verified',
    verificationNote: 'Identity and hospital reference verified.',
    accountStatus: 'Active',
    ratingAvg: 4.8,
    reviewCount: 34,
    completedShiftsCount: 196,
  },
  {
    id: 'nurse_priya_nair',
    ownerId: 'starter_priya_nair',
    displayName: 'Priya Nair, BSN',
    photoUrl: '/src/assets/images/nurse_portrait_priya_1796382151031.jpg',
    bio: 'Compassionate home care nurse specializing in diabetes glucose tracking, hydration schedules, and structured daily vitals reporting for elderly parents living with family.',
    city: 'Dhaka',
    serviceArea: 'Dhanmondi & Lalmatia',
    specialities: ['Medication & Diabetes Support', 'Elderly Care', 'Post-Operative Support'],
    languages: ['English', 'Bengali', 'Hindi'],
    experienceYears: 6,
    hourlyRate: 32,
    minHours: 3,
    additionalFeeNote: 'Standard daytime rate includes vitals log.',
    available: true,
    preferredDays: ['Sun', 'Mon', 'Tue', 'Thu', 'Fri'],
    workingHoursStart: '08:00',
    workingHoursEnd: '18:00',
    certificationsSummary: ['BSN Registered Nurse', 'Diabetes Educator Certificate'],
    verificationStatus: 'Verified',
    verificationNote: 'Verified credentials on file.',
    accountStatus: 'Active',
    ratingAvg: 4.9,
    reviewCount: 19,
    completedShiftsCount: 88,
  },
  {
    id: 'nurse_claire_beaumont',
    ownerId: 'starter_claire_beaumont',
    displayName: 'Claire Beaumont, RN',
    photoUrl: '/src/assets/images/nurse_portrait_claire_1796382151328.jpg',
    bio: '16 years guiding families through memory care, sundowning routines, and dignified palliative comfort at home with clear daily communication.',
    city: 'Dhaka',
    serviceArea: 'Bashundhara R/A',
    specialities: ['Dementia & Alzheimer Care', 'Palliative Comfort Care', 'Elderly Care'],
    languages: ['English', 'French'],
    experienceYears: 16,
    hourlyRate: 48,
    minHours: 4,
    additionalFeeNote: 'Weekly care package coordination available.',
    available: true,
    preferredDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Sat'],
    workingHoursStart: '07:30',
    workingHoursEnd: '19:30',
    certificationsSummary: ['Dementia Care Specialist', 'Palliative Care Certification', 'RN License Active'],
    verificationStatus: 'Verified',
    verificationNote: 'Senior credential review completed.',
    accountStatus: 'Active',
    ratingAvg: 5.0,
    reviewCount: 41,
    completedShiftsCount: 230,
  },
];

/**
 * Seeds starter platform settings and verified nurses into Firestore when an Admin signs in
 * and the directory has not yet been initialized.
 */
export async function seedStarterDirectoryIfAdmin(adminUid: string): Promise<boolean> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return false;

  const settingsRef = doc(db, 'platform_settings', 'default');
  const existingSettings = await getDoc(settingsRef);
  if (existingSettings.exists()) {
    return false;
  }

  const batch = writeBatch(db);
  batch.set(settingsRef, {
    serviceAreas: DEFAULT_PLATFORM_SETTINGS.serviceAreas,
    specialities: DEFAULT_PLATFORM_SETTINGS.specialities,
    serviceFeePercent: DEFAULT_PLATFORM_SETTINGS.serviceFeePercent,
    cancellationPolicy: DEFAULT_PLATFORM_SETTINGS.cancellationPolicy,
    refundPolicy: DEFAULT_PLATFORM_SETTINGS.refundPolicy,
    announcement: DEFAULT_PLATFORM_SETTINGS.announcement,
    updatedAt: serverTimestamp(),
  });

  for (const nurse of STARTER_PUBLIC_NURSES) {
    const { id, ...rest } = nurse;
    batch.set(doc(db, 'nurses_public', id), {
      ...rest,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // Ensure admin allowlist record exists
  batch.set(doc(db, 'admins', adminUid), {
    uid: adminUid,
    email: user.email || 'admin@carenest.local',
    grantedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'audit_logs', `seed_${Date.now()}`), {
    actorId: adminUid,
    actorEmail: user.email || 'admin@carenest.local',
    actorRole: 'admin',
    action: 'INITIALIZE_STARTER_DIRECTORY',
    targetType: 'platform_settings',
    targetId: 'default',
    details: 'Seeded default service areas, specialities, policies, and 4 verified starter nurses.',
    createdAt: serverTimestamp(),
  });

  await batch.commit();
  return true;
}
