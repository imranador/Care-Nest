import React, { useMemo, useState } from 'react';
import {
  ShieldCheck,
  Users,
  Calendar,
  AlertTriangle,
  Settings,
  FileSearch,
  CheckCircle2,
  XCircle,
  RefreshCw,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
  clampStr,
  recordAuditLog,
  createInAppNotification,
} from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { DEFAULT_PLATFORM_SETTINGS, seedStarterDirectoryIfAdmin } from '../lib/seedData';
import {
  UserAccount,
  NursePublicProfile,
  NursePrivateProfile,
  Booking,
  Complaint,
  NurseReview,
  AuditLog,
  PlatformSetting,
  VerificationStatus,
  ComplaintStatus,
} from '../types/carenest';

interface AdminWorkspaceProps {
  users: UserAccount[];
  nursesPublic: NursePublicProfile[];
  nursesPrivate: NursePrivateProfile[];
  bookings: Booking[];
  complaints: Complaint[];
  reviews: NurseReview[];
  auditLogs: AuditLog[];
  platformSettings: PlatformSetting;
}

type AdminTab = 'overview' | 'verification' | 'accounts' | 'bookings' | 'complaints' | 'settings';

export function AdminWorkspace({
  users,
  nursesPublic,
  nursesPrivate,
  bookings,
  complaints,
  reviews,
  auditLogs,
  platformSettings,
}: AdminWorkspaceProps) {
  const { firebaseUser } = useAuth();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [adminMessage, setAdminMessage] = useState('');

  // Verification review note
  const [verifyNotes, setVerifyNotes] = useState<Record<string, string>>({});

  // Booking filter & replacement
  const [bookingFilter, setBookingFilter] = useState<string>('All');
  const [replacementPick, setReplacementPick] = useState<Record<string, string>>({});

  // Complaint notes
  const [complaintNotes, setComplaintNotes] = useState<Record<string, string>>({});

  // Platform settings editor
  const [areasInput, setAreasInput] = useState(platformSettings.serviceAreas.join(', '));
  const [specsInput, setSpecsInput] = useState(platformSettings.specialities.join(', '));
  const [feePercent, setFeePercent] = useState(platformSettings.serviceFeePercent);
  const [cancelPolicy, setCancelPolicy] = useState(platformSettings.cancellationPolicy);
  const [refundPolicy, setRefundPolicy] = useState(platformSettings.refundPolicy);
  const [announcement, setAnnouncement] = useState(platformSettings.announcement);
  const [settingsBusy, setSettingsBusy] = useState(false);

  const verifiedNurses = useMemo(
    () => nursesPublic.filter((n) => n.verificationStatus === 'Verified' && n.accountStatus === 'Active'),
    [nursesPublic]
  );

  const stats = useMemo(
    () => ({
      totalUsers: users.length,
      totalNurses: nursesPublic.length,
      verifiedNurses: verifiedNurses.length,
      pendingVerifications: nursesPublic.filter((n) =>
        ['Pending', 'Needs More Information'].includes(n.verificationStatus)
      ).length,
      activeBookings: bookings.filter((b) =>
        ['Pending', 'Accepted', 'InProgress', 'ReplacementRequested'].includes(b.status)
      ).length,
      completedShifts: bookings.filter((b) => b.status === 'Completed').length,
      openComplaints: complaints.filter((c) => ['Submitted', 'Under Review'].includes(c.status))
        .length,
    }),
    [users, nursesPublic, verifiedNurses, bookings, complaints]
  );

  const handleSeedDirectory = async () => {
    if (!firebaseUser) return;
    try {
      const seeded = await seedStarterDirectoryIfAdmin(firebaseUser.uid);
      setAdminMessage(
        seeded
          ? 'Starter directory (4 verified nurses & default service areas) published to Firestore.'
          : 'Platform directory is already initialized.'
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'platform_settings/default');
    }
  };

  const handleVerifyNurse = async (
    nurse: NursePublicProfile,
    nextStatus: VerificationStatus
  ) => {
    if (!nurse.id) return;
    const note =
      verifyNotes[nurse.id] ||
      (nextStatus === 'Verified'
        ? 'Credentials and identity verified by CareNest Oversight.'
        : nextStatus === 'Needs More Information'
        ? 'Please upload a clearer nursing license document.'
        : 'Verification criteria not met.');
    try {
      await updateDoc(doc(db, 'nurses_public', nurse.id), {
        verificationStatus: nextStatus,
        verificationNote: clampStr(note, 400),
        updatedAt: serverTimestamp(),
      });
      await createInAppNotification({
        recipientId: nurse.ownerId,
        title: `Verification Status: ${nextStatus}`,
        message: note,
        category: 'verification',
      });
      await recordAuditLog({
        actorRole: 'admin',
        action: `NURSE_VERIFICATION_${nextStatus.toUpperCase().replace(/\s+/g, '_')}`,
        targetType: 'nurses_public',
        targetId: nurse.id,
        details: `${nurse.displayName}: ${note}`,
      });
      setAdminMessage(`${nurse.displayName} marked as ${nextStatus}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `nurses_public/${nurse.id}`);
    }
  };

  const handleToggleAccountStatus = async (user: UserAccount) => {
    const nextStatus = user.accountStatus === 'Active' ? 'Suspended' : 'Active';
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        accountStatus: nextStatus,
        updatedAt: serverTimestamp(),
      });
      const matchingNurse = nursesPublic.find((n) => n.ownerId === user.uid);
      if (matchingNurse?.id) {
        await updateDoc(doc(db, 'nurses_public', matchingNurse.id), {
          accountStatus: nextStatus,
          updatedAt: serverTimestamp(),
        });
      }
      await recordAuditLog({
        actorRole: 'admin',
        action: `USER_STATUS_${nextStatus.toUpperCase()}`,
        targetType: 'users',
        targetId: user.uid,
        details: `Set ${user.email} accountStatus to ${nextStatus}.`,
      });
      setAdminMessage(`Account ${user.email} is now ${nextStatus}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
    }
  };

  const handleAssignReplacement = async (booking: Booking) => {
    if (!booking.id) return;
    const newNurseId = replacementPick[booking.id];
    const replacement = verifiedNurses.find((n) => n.id === newNurseId);
    if (!replacement?.id) return;

    try {
      await updateDoc(doc(db, 'bookings', booking.id), {
        nurseId: replacement.id,
        nurseOwnerId: replacement.ownerId,
        nurseName: replacement.displayName,
        status: 'Accepted',
        updatedAt: serverTimestamp(),
      });
      await createInAppNotification({
        recipientId: booking.familyOwnerId,
        title: 'Replacement Nurse Assigned',
        message: `${replacement.displayName} has been assigned to your ${booking.date} shift for ${booking.patientName}.`,
        category: 'booking',
      });
      await createInAppNotification({
        recipientId: replacement.ownerId,
        title: 'New Assigned Shift (Replacement)',
        message: `Admin assigned you to ${booking.patientName} on ${booking.date} (${booking.startTime}–${booking.endTime}).`,
        category: 'booking',
      });
      await recordAuditLog({
        actorRole: 'admin',
        action: 'ASSIGN_REPLACEMENT_NURSE',
        targetType: 'bookings',
        targetId: booking.id,
        details: `Replaced nurse with ${replacement.displayName}.`,
      });
      setAdminMessage(`Assigned ${replacement.displayName} to booking ${booking.id}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `bookings/${booking.id}`);
    }
  };

  const handleRefundBooking = async (booking: Booking, kind: 'Refunded' | 'Partially Refunded') => {
    if (!booking.id) return;
    try {
      await updateDoc(doc(db, 'bookings', booking.id), {
        paymentStatus: kind,
        updatedAt: serverTimestamp(),
      });
      await createInAppNotification({
        recipientId: booking.familyOwnerId,
        title: `Payment ${kind}`,
        message: `Refund processed for ${booking.patientName} shift on ${booking.date}.`,
        category: 'payment',
      });
      await recordAuditLog({
        actorRole: 'admin',
        action: 'PROCESS_REFUND',
        targetType: 'bookings',
        targetId: booking.id,
        details: `Marked payment as ${kind}.`,
      });
      setAdminMessage(`Booking ${booking.id} marked ${kind}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `bookings/${booking.id}`);
    }
  };

  const handleUpdateComplaint = async (
    c: Complaint,
    nextStatus: ComplaintStatus,
    escalateToggle?: boolean
  ) => {
    if (!c.id) return;
    const note = complaintNotes[c.id] ?? c.adminResolutionNote ?? '';
    const escalated = escalateToggle !== undefined ? escalateToggle : c.escalated;
    try {
      await updateDoc(doc(db, 'complaints', c.id), {
        status: nextStatus,
        adminResolutionNote: clampStr(note, 1000),
        escalated,
        updatedAt: serverTimestamp(),
      });
      await createInAppNotification({
        recipientId: c.reporterId,
        title: `Complaint Update: ${nextStatus}`,
        message: note || `Your ${c.category} report status changed to ${nextStatus}.`,
        category: 'complaint',
      });
      await recordAuditLog({
        actorRole: 'admin',
        action: 'UPDATE_COMPLAINT_STATUS',
        targetType: 'complaints',
        targetId: c.id,
        details: `Set status=${nextStatus}, escalated=${escalated}.`,
      });
      setAdminMessage(`Complaint updated to ${nextStatus}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `complaints/${c.id}`);
    }
  };

  const handleModerateReview = async (rev: NurseReview, status: 'Published' | 'Removed') => {
    if (!rev.id) return;
    try {
      await updateDoc(doc(db, 'reviews', rev.id), {
        moderationStatus: status,
        updatedAt: serverTimestamp(),
      });
      await recordAuditLog({
        actorRole: 'admin',
        action: `MODERATE_REVIEW_${status.toUpperCase()}`,
        targetType: 'reviews',
        targetId: rev.id,
        details: `Review by ${rev.reviewerName} set to ${status}.`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `reviews/${rev.id}`);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsBusy(true);
    try {
      await setDoc(doc(db, 'platform_settings', 'default'), {
        serviceAreas: areasInput
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 30),
        specialities: specsInput
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 25),
        serviceFeePercent: Number(feePercent),
        cancellationPolicy: clampStr(cancelPolicy, 800),
        refundPolicy: clampStr(refundPolicy, 800),
        announcement: clampStr(announcement, 500),
        updatedAt: serverTimestamp(),
      });
      await recordAuditLog({
        actorRole: 'admin',
        action: 'UPDATE_PLATFORM_SETTINGS',
        targetType: 'platform_settings',
        targetId: 'default',
        details: 'Updated service areas, specialities, fee percent, and policies.',
      });
      setAdminMessage('Platform settings updated.');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'platform_settings/default');
    } finally {
      setSettingsBusy(false);
    }
  };

  const tabs: { id: AdminTab; label: string }[] = [
    { id: 'overview', label: 'Platform Overview' },
    { id: 'verification', label: `Verification Queue (${stats.pendingVerifications})` },
    { id: 'accounts', label: `Users & Nurses (${users.length})` },
    { id: 'bookings', label: `Bookings & Refunds (${bookings.length})` },
    { id: 'complaints', label: `Complaints & Reviews (${stats.openComplaints})` },
    { id: 'settings', label: 'Policies & Audit Logs' },
  ];

  const filteredBookings = useMemo(() => {
    if (bookingFilter === 'All') return bookings;
    return bookings.filter((b) => b.status === bookingFilter);
  }, [bookings, bookingFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={handleSeedDirectory}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Sync Starter Directory
        </button>
      </div>

      {adminMessage && (
        <div className="flex items-center justify-between p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900">
          <span>{adminMessage}</span>
          <button type="button" onClick={() => setAdminMessage('')} className="hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* TAB 1: OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            {[
              { label: 'Total Accounts', val: stats.totalUsers },
              { label: 'Registered Nurses', val: stats.totalNurses },
              { label: 'Verified Nurses', val: stats.verifiedNurses },
              { label: 'Active Bookings', val: stats.activeBookings },
              { label: 'Completed Shifts', val: stats.completedShifts },
              { label: 'Open Complaints', val: stats.openComplaints },
            ].map((k) => (
              <div key={k.label} className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs text-slate-500">{k.label}</div>
                <div className="text-2xl font-mono tabular-nums font-semibold text-slate-900 mt-1">
                  {k.val}
                </div>
              </div>
            ))}
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#0F766E]" />
                <h3 className="text-base font-semibold text-slate-900">
                  Action Required: Verification & Replacements
                </h3>
              </div>
              <div className="text-xs text-slate-600 space-y-2">
                <div>
                  Pending Nurse Credentials:{' '}
                  <strong className="font-mono text-slate-900">{stats.pendingVerifications}</strong>
                </div>
                <div>
                  Replacement Requests:{' '}
                  <strong className="font-mono text-slate-900">
                    {bookings.filter((b) => b.status === 'ReplacementRequested').length}
                  </strong>
                </div>
                <div>
                  Flagged Reviews:{' '}
                  <strong className="font-mono text-slate-900">
                    {reviews.filter((r) => r.moderationStatus === 'Flagged').length}
                  </strong>
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <div className="flex items-center gap-2">
                <FileSearch className="w-4 h-4 text-[#0F766E]" />
                <h3 className="text-base font-semibold text-slate-900">Latest Audit Activity</h3>
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {auditLogs.slice(0, 5).map((log) => (
                  <div key={log.id} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-medium text-slate-900">{log.action}</span>
                      <span className="text-slate-500 ml-2">{log.details}</span>
                    </div>
                    <span className="text-slate-500 shrink-0">{log.actorRole}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: NURSE VERIFICATION QUEUE */}
      {tab === 'verification' && (
        <div className="space-y-4">
          {nursesPublic.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
              No nurse profiles registered yet.
            </div>
          ) : (
            nursesPublic.map((nurse) => {
              const priv = nursesPrivate.find((p) => p.ownerId === nurse.ownerId);
              return (
                <div
                  key={nurse.id}
                  className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="text-base font-semibold text-slate-900">
                        {nurse.displayName}
                      </div>
                      <div className="text-slate-600 mt-0.5">
                        {nurse.serviceArea}, {nurse.city} · ${nurse.hourlyRate}/hr ·{' '}
                        {nurse.experienceYears} yrs exp
                      </div>
                    </div>
                    <span
                      className={`font-semibold ${
                        nurse.verificationStatus === 'Verified'
                          ? 'text-emerald-700'
                          : nurse.verificationStatus === 'Rejected'
                          ? 'text-red-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {nurse.verificationStatus}
                    </span>
                  </div>

                  {priv && (
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 grid sm:grid-cols-3 gap-3">
                      <div>
                        <span className="text-slate-500">License Number:</span>{' '}
                        <strong className="font-mono text-slate-900">{priv.licenseNumber}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500">Email & Phone:</span>{' '}
                        <span className="text-slate-900">
                          {priv.email} · {priv.phone}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500">Education:</span>{' '}
                        <span className="text-slate-900">{priv.education || '—'}</span>
                      </div>
                      <div className="sm:col-span-3">
                        <span className="text-slate-500">Uploaded Documents:</span>{' '}
                        {priv.documents && priv.documents.length > 0
                          ? priv.documents.map((d) => `${d.category} (${d.name})`).join(' · ')
                          : 'No files attached'}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      type="text"
                      value={verifyNotes[nurse.id || ''] ?? nurse.verificationNote ?? ''}
                      onChange={(e) =>
                        nurse.id &&
                        setVerifyNotes((prev) => ({ ...prev, [nurse.id!]: e.target.value }))
                      }
                      placeholder="Review note for nurse..."
                      className="flex-1 min-w-[240px] px-3 py-2 text-xs border border-slate-200 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => handleVerifyNurse(nurse, 'Verified')}
                      className="inline-flex items-center gap-1 px-3.5 py-2 bg-[#0F766E] text-white rounded-lg font-medium"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Verify
                    </button>
                    <button
                      type="button"
                      onClick={() => handleVerifyNurse(nurse, 'Needs More Information')}
                      className="px-3.5 py-2 bg-amber-50 border border-amber-200 text-amber-900 rounded-lg font-medium"
                    >
                      Needs Info
                    </button>
                    <button
                      type="button"
                      onClick={() => handleVerifyNurse(nurse, 'Rejected')}
                      className="inline-flex items-center gap-1 px-3.5 py-2 bg-red-50 border border-red-200 text-red-800 rounded-lg font-medium"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Reject
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 3: USER & NURSE ACCOUNTS */}
      {tab === 'accounts' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#0F766E]" />
            <h3 className="text-base font-semibold text-slate-900">User & Nurse Accounts</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-4">Name</th>
                  <th className="py-2 pr-4">Email</th>
                  <th className="py-2 pr-4">Role</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.uid}>
                    <td className="py-2.5 pr-4 font-medium text-slate-900">{u.displayName}</td>
                    <td className="py-2.5 pr-4 font-mono">{u.email}</td>
                    <td className="py-2.5 pr-4 capitalize">{u.role}</td>
                    <td className="py-2.5 pr-4">
                      <span
                        className={`font-medium ${
                          u.accountStatus === 'Active' ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {u.accountStatus}
                      </span>
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleToggleAccountStatus(u)}
                        className={`px-3 py-1 rounded-md font-medium ${
                          u.accountStatus === 'Active'
                            ? 'bg-red-50 text-red-700 border border-red-200'
                            : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        }`}
                      >
                        {u.accountStatus === 'Active' ? 'Suspend' : 'Reactivate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: BOOKINGS, REPLACEMENTS & PAYMENTS */}
      {tab === 'bookings' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#0F766E]" />
              <h3 className="text-base font-semibold text-slate-900">
                Bookings, Replacements & Refunds
              </h3>
            </div>
            <select
              value={bookingFilter}
              onChange={(e) => setBookingFilter(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
            >
              {[
                'All',
                'Pending',
                'Accepted',
                'InProgress',
                'Completed',
                'ReplacementRequested',
                'Cancelled',
              ].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="divide-y divide-slate-100">
            {filteredBookings.map((b) => (
              <div key={b.id} className="py-3.5 flex flex-wrap items-center justify-between gap-4 text-xs">
                <div className="space-y-0.5">
                  <div className="font-semibold text-slate-900">
                    {b.patientName} ← {b.nurseName}
                  </div>
                  <div className="font-mono tabular-nums text-slate-600">
                    {b.date} · {b.startTime}–{b.endTime} · ${b.totalCost.toFixed(2)} · Status:{' '}
                    {b.status} · Payment: {b.paymentStatus}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {b.status === 'ReplacementRequested' && (
                    <div className="flex items-center gap-1.5">
                      <select
                        value={replacementPick[b.id || ''] || ''}
                        onChange={(e) =>
                          b.id &&
                          setReplacementPick((prev) => ({ ...prev, [b.id!]: e.target.value }))
                        }
                        className="px-2 py-1.5 border border-slate-200 rounded-md bg-white"
                      >
                        <option value="">Assign replacement...</option>
                        {verifiedNurses
                          .filter((n) => n.id !== b.nurseId)
                          .map((n) => (
                            <option key={n.id} value={n.id}>
                              {n.displayName} (${n.hourlyRate}/hr)
                            </option>
                          ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => handleAssignReplacement(b)}
                        className="px-3 py-1.5 bg-[#0F766E] text-white rounded-md font-medium"
                      >
                        Assign
                      </button>
                    </div>
                  )}
                  {b.paymentStatus === 'Paid' && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleRefundBooking(b, 'Partially Refunded')}
                        className="px-2.5 py-1 bg-amber-50 border border-amber-200 text-amber-900 rounded-md"
                      >
                        Partial Refund
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRefundBooking(b, 'Refunded')}
                        className="px-2.5 py-1 bg-red-50 border border-red-200 text-red-800 rounded-md"
                      >
                        Full Refund
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: COMPLAINTS & REVIEW MODERATION */}
      {tab === 'complaints' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700" />
              <h3 className="text-base font-semibold text-slate-900">
                Complaints & Safety Escalations ({complaints.length})
              </h3>
            </div>
            {complaints.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">No complaints filed.</p>
            ) : (
              <div className="space-y-4">
                {complaints.map((c) => (
                  <div key={c.id} className="border border-slate-200 rounded-lg p-4 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-900">
                        {c.category} — {c.reporterName} ({c.reporterRole})
                      </span>
                      <span className="font-medium text-[#0F766E]">
                        {c.status} {c.escalated ? '· ESCALATED' : ''}
                      </span>
                    </div>
                    <p className="text-slate-700">{c.description}</p>
                    {c.evidenceSummary && (
                      <div className="text-slate-500">Evidence: {c.evidenceSummary}</div>
                    )}
                    <input
                      type="text"
                      value={complaintNotes[c.id || ''] ?? c.adminResolutionNote ?? ''}
                      onChange={(e) =>
                        c.id &&
                        setComplaintNotes((prev) => ({ ...prev, [c.id!]: e.target.value }))
                      }
                      placeholder="Resolution note..."
                      className="w-full px-3 py-1.5 border border-slate-200 rounded-lg"
                    />
                    <div className="flex flex-wrap gap-2">
                      {(['Under Review', 'Resolved', 'Closed'] as ComplaintStatus[]).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => handleUpdateComplaint(c, st)}
                          className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-900 rounded-md font-medium"
                        >
                          Mark {st}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => handleUpdateComplaint(c, 'Under Review', !c.escalated)}
                        className="px-3 py-1 bg-red-50 border border-red-200 text-red-800 rounded-md font-medium"
                      >
                        {c.escalated ? 'Clear Escalation' : 'Escalate Safety Concern'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">
              Review Moderation ({reviews.length})
            </h3>
            <div className="space-y-3">
              {reviews.map((r) => (
                <div key={r.id} className="border border-slate-200 rounded-lg p-3 text-xs space-y-1.5">
                  <div className="flex justify-between font-semibold">
                    <span>{r.reviewerName}</span>
                    <span>
                      {r.overallRating}/5 · {r.moderationStatus}
                    </span>
                  </div>
                  <p className="text-slate-700">{r.comment}</p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleModerateReview(r, 'Published')}
                      className="px-2.5 py-1 bg-emerald-50 text-emerald-800 rounded"
                    >
                      Publish
                    </button>
                    <button
                      type="button"
                      onClick={() => handleModerateReview(r, 'Removed')}
                      className="px-2.5 py-1 bg-red-50 text-red-700 rounded"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: PLATFORM SETTINGS & AUDIT LOGS */}
      {tab === 'settings' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveSettings}
            className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-xs"
          >
            <div className="flex items-center gap-2">
              <Settings className="w-4 h-4 text-[#0F766E]" />
              <h3 className="text-base font-semibold text-slate-900">
                Service Areas, Categories & Policies
              </h3>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Service Areas (comma-separated)
              </label>
              <textarea
                rows={2}
                value={areasInput}
                onChange={(e) => setAreasInput(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Clinical Specialities (comma-separated)
              </label>
              <textarea
                rows={2}
                value={specsInput}
                onChange={(e) => setSpecsInput(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Platform Fee (%)</label>
              <input
                type="number"
                min={0}
                max={30}
                value={feePercent}
                onChange={(e) => setFeePercent(Number(e.target.value))}
                className="w-32 px-3 py-2 font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Cancellation Policy</label>
              <textarea
                rows={2}
                value={cancelPolicy}
                onChange={(e) => setCancelPolicy(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Refund Policy</label>
              <textarea
                rows={2}
                value={refundPolicy}
                onChange={(e) => setRefundPolicy(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Platform Announcement</label>
              <input
                value={announcement}
                onChange={(e) => setAnnouncement(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <button
              type="submit"
              disabled={settingsBusy}
              className="px-4 py-2 bg-[#0F766E] text-white font-medium rounded-lg"
            >
              {settingsBusy ? 'Saving...' : 'Save Platform Settings'}
            </button>
          </form>

          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">
              Immutable Audit Log ({auditLogs.length})
            </h3>
            <div className="space-y-2 max-h-[480px] overflow-y-auto text-xs divide-y divide-slate-100">
              {auditLogs.map((log) => (
                <div key={log.id} className="pt-2 space-y-0.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-slate-900">{log.action}</span>
                    <span className="text-slate-500">{log.actorEmail}</span>
                  </div>
                  <div className="text-slate-600">{log.details}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
