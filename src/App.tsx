import React, { useEffect, useMemo, useState } from 'react';
import {
  LogOut,
  Search,
  Users,
  Stethoscope,
  ShieldCheck,
  AlertTriangle,
  MailWarning,
  RefreshCw,
} from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
} from './lib/firebase';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthModal } from './components/AuthModal';
import { PublicDiscovery } from './components/PublicDiscovery';
import { FamilyWorkspace, FamilyTab } from './components/FamilyWorkspace';
import { NurseWorkspace } from './components/NurseWorkspace';
import { AdminWorkspace } from './components/AdminWorkspace';
import { DEFAULT_PLATFORM_SETTINGS, STARTER_PUBLIC_NURSES } from './lib/seedData';
import {
  UserAccount,
  NursePublicProfile,
  NursePrivateProfile,
  PatientProfile,
  Booking,
  CareReport,
  BookingMessage,
  NurseReview,
  Complaint,
  NotificationItem,
  FamilyInvite,
  AuditLog,
  PlatformSetting,
} from './types/carenest';

function CareNestShell() {
  const {
    firebaseUser,
    userAccount,
    isAdmin,
    authReady,
    activeWorkspace,
    setActiveWorkspace,
    openAuthModal,
    resendVerificationEmail,
    refreshAuthUser,
    signOut,
  } = useAuth();

  const [nursesPublic, setNursesPublic] = useState<NursePublicProfile[]>([]);
  const [nursesLoading, setNursesLoading] = useState(true);
  const [reviews, setReviews] = useState<NurseReview[]>([]);
  const [platformSettings, setPlatformSettings] = useState<PlatformSetting>(
    DEFAULT_PLATFORM_SETTINGS
  );

  // Authenticated collections
  const [patients, setPatients] = useState<PatientProfile[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [careReports, setCareReports] = useState<CareReport[]>([]);
  const [messages, setMessages] = useState<BookingMessage[]>([]);
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [familyInvites, setFamilyInvites] = useState<FamilyInvite[]>([]);

  // Nurse specific
  const [myNursePublic, setMyNursePublic] = useState<NursePublicProfile | null>(null);
  const [myNursePrivate, setMyNursePrivate] = useState<NursePrivateProfile | null>(null);

  // Admin specific
  const [allUsers, setAllUsers] = useState<UserAccount[]>([]);
  const [allNursesPrivate, setAllNursesPrivate] = useState<NursePrivateProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  const [familyTabIntent, setFamilyTabIntent] = useState<FamilyTab>('overview');
  const [verificationResent, setVerificationResent] = useState(false);

  // 1. Public Catalog + Platform Settings + Published Reviews
  useEffect(() => {
    const unsubSettings = onSnapshot(
      doc(db, 'platform_settings', 'default'),
      (snap) => {
        if (snap.exists()) {
          setPlatformSettings({ id: snap.id, ...(snap.data() as PlatformSetting) });
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'platform_settings/default')
    );

    const nursesQuery = isAdmin
      ? query(collection(db, 'nurses_public'))
      : query(collection(db, 'nurses_public'), where('verificationStatus', '==', 'Verified'));

    const unsubNurses = onSnapshot(
      nursesQuery,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as NursePublicProfile) }));
        setNursesPublic(list);
        setNursesLoading(false);
      },
      (err) => {
        setNursesLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'nurses_public');
      }
    );

    const reviewsQuery = isAdmin
      ? query(collection(db, 'reviews'))
      : query(collection(db, 'reviews'), where('moderationStatus', '==', 'Published'));

    const unsubReviews = onSnapshot(
      reviewsQuery,
      (snap) => {
        setReviews(snap.docs.map((d) => ({ id: d.id, ...(d.data() as NurseReview) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'reviews')
    );

    return () => {
      unsubSettings();
      unsubNurses();
      unsubReviews();
    };
  }, [isAdmin]);

  // 2. Authenticated User-Scoped Subscriptions
  useEffect(() => {
    if (!authReady || !firebaseUser) {
      setPatients([]);
      setBookings([]);
      setCareReports([]);
      setMessages([]);
      setComplaints([]);
      setNotifications([]);
      setFamilyInvites([]);
      setMyNursePublic(null);
      setMyNursePrivate(null);
      setAllUsers([]);
      setAllNursesPrivate([]);
      setAuditLogs([]);
      return;
    }

    const uid = firebaseUser.uid;
    const unsubs: (() => void)[] = [];

    // Notifications
    unsubs.push(
      onSnapshot(
        query(collection(db, 'notifications'), where('recipientId', '==', uid), limit(30)),
        (snap) => setNotifications(snap.docs.map((d) => ({ id: d.id, ...(d.data() as NotificationItem) }))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
      )
    );

    // Nurse own public & private profiles
    unsubs.push(
      onSnapshot(
        query(collection(db, 'nurses_public'), where('ownerId', '==', uid)),
        (snap) => {
          const first = snap.docs[0];
          setMyNursePublic(first ? { id: first.id, ...(first.data() as NursePublicProfile) } : null);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'nurses_public')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'nurses_private'), where('ownerId', '==', uid)),
        (snap) => {
          const first = snap.docs[0];
          setMyNursePrivate(first ? { id: first.id, ...(first.data() as NursePrivateProfile) } : null);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'nurses_private')
      )
    );

    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          collection(db, 'patients'),
          (snap) => setPatients(snap.docs.map((d) => ({ id: d.id, ...(d.data() as PatientProfile) }))),
          (err) => handleFirestoreError(err, OperationType.LIST, 'patients')
        ),
        onSnapshot(
          collection(db, 'bookings'),
          (snap) => setBookings(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Booking) }))),
          (err) => handleFirestoreError(err, OperationType.LIST, 'bookings')
        ),
        onSnapshot(
          collection(db, 'care_reports'),
          (snap) => setCareReports(snap.docs.map((d) => ({ id: d.id, ...(d.data() as CareReport) }))),
          (err) => handleFirestoreError(err, OperationType.LIST, 'care_reports')
        ),
        onSnapshot(
          collection(db, 'messages'),
          (snap) => setMessages(snap.docs.map((d) => ({ id: d.id, ...(d.data() as BookingMessage) }))),
          (err) => handleFirestoreError(err, OperationType.LIST, 'messages')
        ),
        onSnapshot(
          collection(db, 'complaints'),
          (snap) => setComplaints(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Complaint) }))),
          (err) => handleFirestoreError(err, OperationType.LIST, 'complaints')
        ),
        onSnapshot(
          collection(db, 'users'),
          (snap) => setAllUsers(snap.docs.map((d) => ({ id: d.id, ...(d.data() as UserAccount) }))),
          (err) => handleFirestoreError(err, OperationType.LIST, 'users')
        ),
        onSnapshot(
          collection(db, 'nurses_private'),
          (snap) =>
            setAllNursesPrivate(snap.docs.map((d) => ({ id: d.id, ...(d.data() as NursePrivateProfile) }))),
          (err) => handleFirestoreError(err, OperationType.LIST, 'nurses_private')
        ),
        onSnapshot(
          query(collection(db, 'audit_logs'), orderBy('createdAt', 'desc'), limit(60)),
          (snap) => setAuditLogs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as AuditLog) }))),
          (err) => handleFirestoreError(err, OperationType.LIST, 'audit_logs')
        )
      );
    } else {
      // Family & Nurse scoped queries complying with Secure List Query rules
      const roleField = userAccount?.role === 'nurse' ? 'nurseOwnerId' : 'familyOwnerId';
      const patientQuery =
        userAccount?.role === 'nurse'
          ? query(collection(db, 'patients'), where('assignedNurseIds', 'array-contains', uid))
          : query(collection(db, 'patients'), where('ownerId', '==', uid));

      unsubs.push(
        onSnapshot(
          patientQuery,
          (snap) => setPatients(snap.docs.map((d) => ({ id: d.id, ...(d.data() as PatientProfile) }))),
          (err) => handleFirestoreError(err, OperationType.LIST, 'patients')
        ),
        onSnapshot(
          query(collection(db, 'bookings'), where(roleField, '==', uid)),
          (snap) => setBookings(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Booking) }))),
          (err) => handleFirestoreError(err, OperationType.LIST, 'bookings')
        ),
        onSnapshot(
          query(collection(db, 'care_reports'), where(roleField, '==', uid)),
          (snap) => setCareReports(snap.docs.map((d) => ({ id: d.id, ...(d.data() as CareReport) }))),
          (err) => handleFirestoreError(err, OperationType.LIST, 'care_reports')
        ),
        onSnapshot(
          query(collection(db, 'messages'), where(roleField, '==', uid)),
          (snap) => setMessages(snap.docs.map((d) => ({ id: d.id, ...(d.data() as BookingMessage) }))),
          (err) => handleFirestoreError(err, OperationType.LIST, 'messages')
        ),
        onSnapshot(
          query(collection(db, 'complaints'), where('reporterId', '==', uid)),
          (snap) => setComplaints(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Complaint) }))),
          (err) => handleFirestoreError(err, OperationType.LIST, 'complaints')
        )
      );

      if (firebaseUser.email && firebaseUser.emailVerified) {
        unsubs.push(
          onSnapshot(
            query(
              collection(db, 'family_invites'),
              where('invitedEmail', '==', firebaseUser.email.toLowerCase())
            ),
            (snap) =>
              setFamilyInvites(snap.docs.map((d) => ({ id: d.id, ...(d.data() as FamilyInvite) }))),
            (err) => handleFirestoreError(err, OperationType.LIST, 'family_invites')
          ),
          onSnapshot(
            query(
              collection(db, 'patients'),
              where('careManagerEmails', 'array-contains', firebaseUser.email.toLowerCase())
            ),
            (snap) => {
              const shared = snap.docs.map((d) => ({ id: d.id, ...(d.data() as PatientProfile) }));
              setPatients((prev) => {
                const map = new Map(prev.map((p) => [p.id, p]));
                shared.forEach((p) => map.set(p.id, p));
                return Array.from(map.values());
              });
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'patients')
          )
        );
      }
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, firebaseUser, isAdmin, userAccount?.role]);

  // Display starter directory preview on public page if Firestore hasn't been seeded by Admin yet
  const visibleDiscoveryNurses = useMemo(() => {
    if (nursesPublic.length > 0) return nursesPublic;
    return STARTER_PUBLIC_NURSES;
  }, [nursesPublic]);

  const effectiveWorkspace = useMemo(() => {
    if (!firebaseUser) return 'discover';
    if (activeWorkspace === 'admin' && !isAdmin) return userAccount?.role === 'nurse' ? 'nurse' : 'family';
    return activeWorkspace;
  }, [firebaseUser, activeWorkspace, isAdmin, userAccount?.role]);

  // Suspended Account Guard
  if (firebaseUser && userAccount?.accountStatus === 'Suspended') {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="bg-white border border-red-200 rounded-xl max-w-md w-full p-6 space-y-4">
          <div className="flex items-center gap-2 text-red-700">
            <AlertTriangle className="w-5 h-5" />
            <h2 className="text-lg font-semibold text-slate-900">Account Suspended</h2>
          </div>
          <p className="text-sm text-slate-600">
            Your CareNest account is currently suspended pending administrative review. Please
            contact CareNest Oversight for assistance.
          </p>
          <button
            type="button"
            onClick={signOut}
            className="px-4 py-2 bg-slate-900 text-white text-xs font-medium rounded-lg"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      {/* Strict 3-Zone Top Bar for Discovery / Unauthenticated */}
      {effectiveWorkspace === 'discover' ? (
        <>
          <header className="bg-white border-b border-slate-200 sticky top-0 z-40">
            <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
              {/* Zone 1: Brand Wordmark */}
              <button
                type="button"
                onClick={() => setActiveWorkspace('discover')}
                className="font-serif text-xl font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
              >
                CareNest
              </button>

              {/* Zone 2: 4–5 single-line nav links */}
              <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
                <a
                  href="#discover-nurses"
                  className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
                >
                  Find Nurses
                </a>
                <button
                  type="button"
                  onClick={() =>
                    firebaseUser ? setActiveWorkspace('family') : openAuthModal('family')
                  }
                  className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
                >
                  Family Portal
                </button>
                <button
                  type="button"
                  onClick={() =>
                    firebaseUser ? setActiveWorkspace('nurse') : openAuthModal('nurse')
                  }
                  className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
                >
                  Nurse Portal
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setActiveWorkspace('admin')}
                    className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
                  >
                    Admin Console
                  </button>
                )}
              </nav>

              {/* Zone 3: 1 Primary Action */}
              <div className="shrink-0">
                {!firebaseUser ? (
                  <button
                    type="button"
                    onClick={() => openAuthModal('family')}
                    className="px-4 py-2 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    Sign In
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      setActiveWorkspace(
                        isAdmin ? 'admin' : userAccount?.role === 'nurse' ? 'nurse' : 'family'
                      )
                    }
                    className="px-4 py-2 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    Open Dashboard
                  </button>
                )}
              </div>
            </div>
          </header>

          <main className="flex-1">
            <PublicDiscovery
              nurses={visibleDiscoveryNurses}
              reviews={reviews}
              patients={patients}
              bookings={bookings}
              platformSettings={platformSettings}
              nursesLoading={nursesLoading}
              onNavigateToFamilyPatients={() => {
                setFamilyTabIntent('patients');
                setActiveWorkspace('family');
              }}
              onBookingCreated={() => {
                setFamilyTabIntent('schedule');
                setActiveWorkspace('family');
              }}
            />
          </main>

          <footer className="bg-white border-t border-slate-200 py-8">
            <div className="max-w-7xl mx-auto px-6 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
              <div className="font-serif text-sm font-semibold text-slate-900">CareNest</div>
              <div>
                CareNest coordinates in-home nursing support and does not replace emergency services
                or physician diagnosis.
              </div>
              <div className="font-mono tabular-nums">© {new Date().getFullYear()} CareNest</div>
            </div>
          </footer>
        </>
      ) : (
        /* Authenticated SaaS Workspace Layout: Sidebar + Header + Viewport */
        <div className="flex-1 flex flex-col lg:flex-row min-h-screen">
          <aside className="w-full lg:w-64 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 p-5 flex flex-col justify-between gap-6 shrink-0">
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setActiveWorkspace('discover')}
                  className="font-serif text-xl font-semibold text-slate-900 tracking-tight"
                >
                  CareNest
                </button>
              </div>

              <div className="space-y-1">
                <div className="text-[11px] font-medium text-slate-400 px-2.5 pb-1">
                  Workspaces
                </div>

                <button
                  type="button"
                  onClick={() => setActiveWorkspace('discover')}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                >
                  <Search className="w-4 h-4 text-slate-500" />
                  Browse Verified Nurses
                </button>

                {(isAdmin || userAccount?.role === 'family') && (
                  <button
                    type="button"
                    onClick={() => setActiveWorkspace('family')}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors ${
                      effectiveWorkspace === 'family'
                        ? 'bg-[#0F766E]/10 text-[#0F766E]'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Users className="w-4 h-4" />
                    Family Care Portal
                  </button>
                )}

                {(isAdmin || userAccount?.role === 'nurse') && (
                  <button
                    type="button"
                    onClick={() => setActiveWorkspace('nurse')}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors ${
                      effectiveWorkspace === 'nurse'
                        ? 'bg-[#0F766E]/10 text-[#0F766E]'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Stethoscope className="w-4 h-4" />
                    Nurse Duty Portal
                  </button>
                )}

                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setActiveWorkspace('admin')}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors ${
                      effectiveWorkspace === 'admin'
                        ? 'bg-[#0F766E]/10 text-[#0F766E]'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <ShieldCheck className="w-4 h-4" />
                    Admin Oversight
                  </button>
                )}
              </div>
            </div>

            <div className="border-t border-slate-100 pt-4 space-y-3">
              <div className="text-xs">
                <div className="font-semibold text-slate-900 truncate">
                  {userAccount?.displayName || firebaseUser?.displayName || 'CareNest User'}
                </div>
                <div className="text-slate-500 truncate">{firebaseUser?.email}</div>
                <div className="text-[11px] text-[#0F766E] font-medium mt-0.5 capitalize">
                  {isAdmin ? 'Administrator' : `${userAccount?.role || 'family'} account`}
                </div>
              </div>
              <button
                type="button"
                onClick={signOut}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </aside>

          <div className="flex-1 flex flex-col min-w-0">
            <header className="bg-white border-b border-slate-200 px-6 h-14 flex items-center justify-between gap-4">
              <div className="text-sm font-semibold text-slate-900">
                {effectiveWorkspace === 'admin'
                  ? 'Administrator Oversight Console'
                  : effectiveWorkspace === 'nurse'
                  ? 'Nurse Professional Workspace'
                  : 'Family Care Coordination Portal'}
              </div>
              <div className="text-xs text-slate-500 whitespace-nowrap shrink-0">
                CareNest Platform
              </div>
            </header>

            {/* Unverified Email Guard Banner */}
            {firebaseUser && !firebaseUser.emailVerified && (
              <div className="bg-amber-50 border-b border-amber-200 px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950">
                <div className="flex items-center gap-2">
                  <MailWarning className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    Please verify your email address ({firebaseUser.email}) to create patient
                    records, submit bookings, or upload nurse credentials.
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await resendVerificationEmail();
                      setVerificationResent(true);
                    }}
                    className="px-3 py-1.5 bg-white border border-amber-300 rounded-md font-medium"
                  >
                    {verificationResent ? 'Verification Sent' : 'Resend Email'}
                  </button>
                  <button
                    type="button"
                    onClick={refreshAuthUser}
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-amber-900 text-white rounded-md font-medium"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Refresh Status
                  </button>
                </div>
              </div>
            )}

            <main className="flex-1 p-6 max-w-7xl w-full mx-auto">
              {effectiveWorkspace === 'family' && (
                <FamilyWorkspace
                  patients={patients}
                  bookings={bookings}
                  careReports={careReports}
                  messages={messages}
                  reviews={reviews}
                  complaints={complaints}
                  notifications={notifications}
                  familyInvites={familyInvites}
                  initialTab={familyTabIntent}
                  onGoToDiscover={() => setActiveWorkspace('discover')}
                />
              )}

              {effectiveWorkspace === 'nurse' && (
                <NurseWorkspace
                  myNursePublic={myNursePublic}
                  myNursePrivate={myNursePrivate}
                  bookings={bookings}
                  assignedPatients={patients}
                  careReports={careReports}
                  messages={messages}
                  platformSettings={platformSettings}
                />
              )}

              {effectiveWorkspace === 'admin' && isAdmin && (
                <AdminWorkspace
                  users={allUsers}
                  nursesPublic={nursesPublic}
                  nursesPrivate={allNursesPrivate}
                  bookings={bookings}
                  complaints={complaints}
                  reviews={reviews}
                  auditLogs={auditLogs}
                  platformSettings={platformSettings}
                />
              )}
            </main>
          </div>
        </div>
      )}

      <AuthModal />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <CareNestShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
