import React, { useMemo, useState } from 'react';
import {
  PhoneCall,
  Plus,
  UserPlus,
  Calendar,
  FileText,
  MessageSquare,
  CreditCard,
  AlertTriangle,
  Star,
  Printer,
  CheckCircle2,
  Clock,
  ShieldAlert,
  Bell,
  Pill,
  Trash2,
  X,
} from 'lucide-react';
import {
  addDoc,
  collection,
  doc,
  serverTimestamp,
  updateDoc,
  arrayUnion,
  arrayRemove,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
  clampStr,
  recordAuditLog,
  createInAppNotification,
} from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { ShiftCalendar } from './ShiftCalendar';
import {
  PatientProfile,
  Booking,
  CareReport,
  BookingMessage,
  NurseReview,
  Complaint,
  NotificationItem,
  FamilyInvite,
  MedicationScheduleItem,
  ComplaintCategory,
  PermissionLevel,
  BLUEPRINT_LIMITS,
} from '../types/carenest';

interface FamilyWorkspaceProps {
  patients: PatientProfile[];
  bookings: Booking[];
  careReports: CareReport[];
  messages: BookingMessage[];
  reviews: NurseReview[];
  complaints: Complaint[];
  notifications: NotificationItem[];
  familyInvites: FamilyInvite[];
  initialTab?: FamilyTab;
  onGoToDiscover: () => void;
}

export type FamilyTab =
  | 'overview'
  | 'patients'
  | 'schedule'
  | 'reports'
  | 'messages'
  | 'payments'
  | 'safety';

export function FamilyWorkspace({
  patients,
  bookings,
  careReports,
  messages,
  reviews,
  complaints,
  notifications,
  familyInvites,
  initialTab = 'overview',
  onGoToDiscover,
}: FamilyWorkspaceProps) {
  const { firebaseUser, userAccount } = useAuth();
  const [tab, setTab] = useState<FamilyTab>(initialTab);

  // Patient form state
  const [patientModalOpen, setPatientModalOpen] = useState(false);
  const [editingPatient, setEditingPatient] = useState<PatientProfile | null>(null);
  const [pName, setPName] = useState('');
  const [pAge, setPAge] = useState(74);
  const [pGender, setPGender] = useState('Female');
  const [pAddress, setPAddress] = useState('');
  const [pArea, setPArea] = useState('Uttara & North Dhaka');
  const [pCity, setPCity] = useState('Dhaka');
  const [pPrimaryName, setPPrimaryName] = useState('');
  const [pPrimaryPhone, setPPrimaryPhone] = useState('');
  const [pEmergencyName, setPEmergencyName] = useState('');
  const [pEmergencyPhone, setPEmergencyPhone] = useState('');
  const [pLanguage, setPLanguage] = useState('Bengali & English');
  const [pPreferences, setPPreferences] = useState('');
  const [pConditions, setPConditions] = useState('');
  const [pMedicalHistory, setPMedicalHistory] = useState('');
  const [pAllergies, setPAllergies] = useState('');
  const [pDoctorName, setPDoctorName] = useState('');
  const [pDoctorPhone, setPDoctorPhone] = useState('');
  const [pGeneralNotes, setPGeneralNotes] = useState('');
  const [pConsent, setPConsent] = useState(false);
  const [pMeds, setPMeds] = useState<MedicationScheduleItem[]>([]);
  const [medName, setMedName] = useState('');
  const [medDosage, setMedDosage] = useState('');
  const [medTime, setMedTime] = useState('08:00 AM');
  const [pBusy, setPBusy] = useState(false);

  // Family invite modal
  const [invitePatient, setInvitePatient] = useState<PatientProfile | null>(null);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteLevel, setInviteLevel] = useState<PermissionLevel>('Care Manager');

  // Booking actions
  const [paymentBooking, setPaymentBooking] = useState<Booking | null>(null);
  const [paymentMethod, setPaymentMethod] = useState('Card (Visa / Mastercard)');
  const [receiptBooking, setReceiptBooking] = useState<Booking | null>(null);
  const [rescheduleBooking, setRescheduleBooking] = useState<Booking | null>(null);
  const [reschedDate, setReschedDate] = useState('');
  const [reschedStart, setReschedStart] = useState('09:00');
  const [reschedEnd, setReschedEnd] = useState('13:00');

  // Messaging
  const [activeBookingId, setActiveBookingId] = useState<string>('');
  const [msgText, setMsgText] = useState('');
  const [msgAttachment, setMsgAttachment] = useState('');

  // Review modal
  const [reviewBooking, setReviewBooking] = useState<Booking | null>(null);
  const [rProf, setRProf] = useState(5);
  const [rPunct, setRPunct] = useState(5);
  const [rComm, setRComm] = useState(5);
  const [rCare, setRCare] = useState(5);
  const [rComment, setRComment] = useState('');

  // Complaint form
  const [cCategory, setCCategory] = useState<ComplaintCategory>('Safety Concern');
  const [cBookingId, setCBookingId] = useState('');
  const [cDesc, setCDesc] = useState('');
  const [cEvidence, setCEvidence] = useState('');
  const [cBusy, setCBusy] = useState(false);
  const [actionMsg, setActionMsg] = useState('');

  // Medication checklist state (daily reminder helper)
  const [checkedMeds, setCheckedMeds] = useState<Record<string, boolean>>({});

  const activeBookings = useMemo(
    () => bookings.filter((b) => ['Pending', 'Accepted', 'InProgress', 'ReplacementRequested'].includes(b.status)),
    [bookings]
  );

  const selectedChatBooking = useMemo(
    () => bookings.find((b) => b.id === activeBookingId) || bookings[0] || null,
    [bookings, activeBookingId]
  );

  const chatMessages = useMemo(
    () =>
      selectedChatBooking?.id
        ? messages.filter((m) => m.bookingId === selectedChatBooking.id)
        : [],
    [messages, selectedChatBooking]
  );

  const pendingInvitesForMe = useMemo(
    () =>
      familyInvites.filter(
        (inv) =>
          inv.status === 'Pending' &&
          firebaseUser?.email &&
          inv.invitedEmail.toLowerCase() === firebaseUser.email.toLowerCase()
      ),
    [familyInvites, firebaseUser]
  );

  const openNewPatientModal = () => {
    setEditingPatient(null);
    setPName('');
    setPAge(75);
    setPGender('Female');
    setPAddress('');
    setPArea('Uttara & North Dhaka');
    setPCity('Dhaka');
    setPPrimaryName(userAccount?.displayName || '');
    setPPrimaryPhone(userAccount?.phone || '');
    setPEmergencyName('');
    setPEmergencyPhone('');
    setPLanguage('Bengali & English');
    setPPreferences('');
    setPConditions('');
    setPMedicalHistory('');
    setPAllergies('');
    setPDoctorName('');
    setPDoctorPhone('');
    setPGeneralNotes('');
    setPMeds([]);
    setPConsent(false);
    setPatientModalOpen(true);
  };

  const openEditPatientModal = (p: PatientProfile) => {
    setEditingPatient(p);
    setPName(p.fullName);
    setPAge(p.age);
    setPGender(p.gender || 'Female');
    setPAddress(p.address);
    setPArea(p.area);
    setPCity(p.city);
    setPPrimaryName(p.primaryContactName);
    setPPrimaryPhone(p.primaryContactPhone);
    setPEmergencyName(p.emergencyContactName);
    setPEmergencyPhone(p.emergencyContactPhone);
    setPLanguage(p.preferredLanguage);
    setPPreferences(p.carePreferences || '');
    setPConditions(p.conditions.join(', '));
    setPMedicalHistory(p.medicalHistory || '');
    setPAllergies(p.allergies.join(', '));
    setPDoctorName(p.doctorName || '');
    setPDoctorPhone(p.doctorPhone || '');
    setPGeneralNotes(p.generalNotes || '');
    setPMeds(p.medications || []);
    setPConsent(p.consentConfirmed);
    setPatientModalOpen(true);
  };

  const handleSavePatient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !firebaseUser.emailVerified) return;
    setPBusy(true);
    try {
      const conditionsArr = pConditions
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, BLUEPRINT_LIMITS.conditionsMax);
      const allergiesArr = pAllergies
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, BLUEPRINT_LIMITS.allergiesMax);

      if (editingPatient?.id) {
        const isPrimaryOwner = editingPatient.ownerId === firebaseUser.uid;
        if (isPrimaryOwner) {
          await updateDoc(doc(db, 'patients', editingPatient.id), {
            fullName: clampStr(pName, 100),
            age: Number(pAge),
            gender: clampStr(pGender, 40),
            address: clampStr(pAddress, 250),
            area: clampStr(pArea, 100),
            city: clampStr(pCity, 80),
            primaryContactName: clampStr(pPrimaryName, 100),
            primaryContactPhone: clampStr(pPrimaryPhone, 40),
            emergencyContactName: clampStr(pEmergencyName, 100),
            emergencyContactPhone: clampStr(pEmergencyPhone, 40),
            preferredLanguage: clampStr(pLanguage, 60),
            carePreferences: clampStr(pPreferences, 600),
            conditions: conditionsArr,
            medicalHistory: clampStr(pMedicalHistory, 1500),
            medications: pMeds.slice(0, BLUEPRINT_LIMITS.medicationsMax),
            allergies: allergiesArr,
            doctorName: clampStr(pDoctorName, 100),
            doctorPhone: clampStr(pDoctorPhone, 40),
            generalNotes: clampStr(pGeneralNotes, 1200),
            consentConfirmed: pConsent,
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(doc(db, 'patients', editingPatient.id), {
            carePreferences: clampStr(pPreferences, 600),
            conditions: conditionsArr,
            medicalHistory: clampStr(pMedicalHistory, 1500),
            medications: pMeds.slice(0, BLUEPRINT_LIMITS.medicationsMax),
            allergies: allergiesArr,
            doctorName: clampStr(pDoctorName, 100),
            doctorPhone: clampStr(pDoctorPhone, 40),
            generalNotes: clampStr(pGeneralNotes, 1200),
            updatedAt: serverTimestamp(),
          });
        }
        await recordAuditLog({
          actorRole: 'family',
          action: 'UPDATE_PATIENT_PROFILE',
          targetType: 'patients',
          targetId: editingPatient.id,
          details: `Updated care and medical summary for ${pName}.`,
        });
      } else {
        const ref = await addDoc(collection(db, 'patients'), {
          ownerId: firebaseUser.uid,
          fullName: clampStr(pName, 100),
          age: Number(pAge),
          gender: clampStr(pGender, 40),
          address: clampStr(pAddress, 250),
          area: clampStr(pArea, 100),
          city: clampStr(pCity, 80),
          primaryContactName: clampStr(pPrimaryName, 100),
          primaryContactPhone: clampStr(pPrimaryPhone, 40),
          emergencyContactName: clampStr(pEmergencyName, 100),
          emergencyContactPhone: clampStr(pEmergencyPhone, 40),
          preferredLanguage: clampStr(pLanguage, 60),
          carePreferences: clampStr(pPreferences, 600),
          conditions: conditionsArr,
          medicalHistory: clampStr(pMedicalHistory, 1500),
          medications: pMeds.slice(0, BLUEPRINT_LIMITS.medicationsMax),
          allergies: allergiesArr,
          doctorName: clampStr(pDoctorName, 100),
          doctorPhone: clampStr(pDoctorPhone, 40),
          generalNotes: clampStr(pGeneralNotes, 1200),
          prescriptions: [],
          consentConfirmed: pConsent,
          careManagerIds: [],
          viewerIds: [],
          careManagerEmails: [],
          viewerEmails: [],
          assignedNurseIds: [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await recordAuditLog({
          actorRole: 'family',
          action: 'CREATE_PATIENT_PROFILE',
          targetType: 'patients',
          targetId: ref.id,
          details: `Created patient profile for ${pName}.`,
        });
      }
      setPatientModalOpen(false);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'patients');
    } finally {
      setPBusy(false);
    }
  };

  const handleInviteFamily = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !invitePatient?.id || !inviteEmail.trim()) return;
    const cleanEmail = inviteEmail.trim().toLowerCase();
    try {
      await addDoc(collection(db, 'family_invites'), {
        patientId: invitePatient.id,
        patientName: clampStr(invitePatient.fullName, 100),
        ownerId: firebaseUser.uid,
        invitedEmail: clampStr(cleanEmail, 160),
        permissionLevel: inviteLevel,
        status: 'Pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'patients', invitePatient.id), {
        ...(inviteLevel === 'Care Manager'
          ? { careManagerEmails: arrayUnion(cleanEmail) }
          : { viewerEmails: arrayUnion(cleanEmail) }),
        updatedAt: serverTimestamp(),
      });
      await recordAuditLog({
        actorRole: 'family',
        action: 'INVITE_FAMILY_MEMBER',
        targetType: 'patients',
        targetId: invitePatient.id,
        details: `Invited ${cleanEmail} with ${inviteLevel} access.`,
      });
      setInvitePatient(null);
      setInviteEmail('');
      setActionMsg(`Invitation sent to ${cleanEmail} (${inviteLevel}).`);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'family_invites');
    }
  };

  const handleAcceptInvite = async (inv: FamilyInvite) => {
    if (!inv.id || !firebaseUser?.emailVerified) return;
    try {
      await updateDoc(doc(db, 'family_invites', inv.id), {
        status: 'Accepted',
        updatedAt: serverTimestamp(),
      });
      await recordAuditLog({
        actorRole: 'family',
        action: 'ACCEPT_FAMILY_INVITE',
        targetType: 'patients',
        targetId: inv.patientId,
        details: `Accepted ${inv.permissionLevel} access for ${inv.patientName}.`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `family_invites/${inv.id}`);
    }
  };

  const handleRevokeAccess = async (patient: PatientProfile, email: string, level: PermissionLevel) => {
    if (!patient.id) return;
    try {
      await updateDoc(doc(db, 'patients', patient.id), {
        ...(level === 'Care Manager'
          ? { careManagerEmails: arrayRemove(email) }
          : { viewerEmails: arrayRemove(email) }),
        updatedAt: serverTimestamp(),
      });
      await recordAuditLog({
        actorRole: 'family',
        action: 'REVOKE_FAMILY_ACCESS',
        targetType: 'patients',
        targetId: patient.id,
        details: `Revoked ${level} access for ${email}.`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `patients/${patient.id}`);
    }
  };

  const handleBookingStatusAction = async (
    booking: Booking,
    nextStatus: 'Cancelled' | 'ReplacementRequested',
    reason: string
  ) => {
    if (!booking.id) return;
    try {
      await updateDoc(doc(db, 'bookings', booking.id), {
        status: nextStatus,
        cancellationReason: clampStr(reason, 400),
        updatedAt: serverTimestamp(),
      });
      await createInAppNotification({
        recipientId: booking.nurseOwnerId,
        title:
          nextStatus === 'Cancelled'
            ? 'Booking Cancelled by Family'
            : 'Replacement Nurse Requested',
        message: `${booking.patientName} (${booking.date}): ${reason}`,
        category: 'booking',
      });
      setActionMsg(
        nextStatus === 'Cancelled'
          ? 'Booking cancelled.'
          : 'Replacement nurse request logged for administrator assignment.'
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `bookings/${booking.id}`);
    }
  };

  const handleConfirmPayment = async () => {
    if (!paymentBooking?.id) return;
    try {
      await updateDoc(doc(db, 'bookings', paymentBooking.id), {
        paymentStatus: 'Paid',
        paymentMethod,
        updatedAt: serverTimestamp(),
      });
      await createInAppNotification({
        recipientId: paymentBooking.nurseOwnerId,
        title: 'Shift Payment Confirmed',
        message: `Payment of $${paymentBooking.totalCost.toFixed(2)} confirmed for ${paymentBooking.patientName} on ${paymentBooking.date}.`,
        category: 'payment',
      });
      await recordAuditLog({
        actorRole: 'family',
        action: 'COMPLETE_BOOKING_PAYMENT',
        targetType: 'bookings',
        targetId: paymentBooking.id,
        details: `Paid $${paymentBooking.totalCost.toFixed(2)} via ${paymentMethod}.`,
      });
      setPaymentBooking(null);
      setActionMsg('Payment recorded and receipt is ready.');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `bookings/${paymentBooking.id}`);
    }
  };

  const handleSendReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleBooking?.id) return;
    try {
      await updateDoc(doc(db, 'bookings', rescheduleBooking.id), {
        rescheduleRequestedDate: reschedDate,
        rescheduleRequestedStart: reschedStart,
        rescheduleRequestedEnd: reschedEnd,
        updatedAt: serverTimestamp(),
      });
      await createInAppNotification({
        recipientId: rescheduleBooking.nurseOwnerId,
        title: 'Schedule Change Request',
        message: `Family requested moving ${rescheduleBooking.patientName} shift to ${reschedDate} (${reschedStart}–${reschedEnd}).`,
        category: 'schedule',
      });
      setRescheduleBooking(null);
      setActionMsg('Schedule change request sent to nurse.');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `bookings/${rescheduleBooking.id}`);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !selectedChatBooking?.id || !msgText.trim()) return;
    try {
      await addDoc(collection(db, 'messages'), {
        bookingId: selectedChatBooking.id,
        familyOwnerId: selectedChatBooking.familyOwnerId,
        nurseOwnerId: selectedChatBooking.nurseOwnerId,
        senderId: firebaseUser.uid,
        senderName: clampStr(userAccount?.displayName || 'Family Member', 100),
        senderRole: 'family',
        body: clampStr(msgText, BLUEPRINT_LIMITS.messageBodyMax),
        ...(msgAttachment.trim() ? { attachmentLabel: clampStr(msgAttachment, 200) } : {}),
        createdAt: serverTimestamp(),
      });
      setMsgText('');
      setMsgAttachment('');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'messages');
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !reviewBooking?.id || !rComment.trim()) return;
    const overall = Number(((rProf + rPunct + rComm + rCare) / 4).toFixed(1));
    try {
      await addDoc(collection(db, 'reviews'), {
        bookingId: reviewBooking.id,
        nurseId: reviewBooking.nurseId,
        nurseOwnerId: reviewBooking.nurseOwnerId,
        reviewerId: firebaseUser.uid,
        reviewerName: clampStr(userAccount?.displayName || 'Family Caregiver', 100),
        professionalism: rProf,
        punctuality: rPunct,
        communication: rComm,
        careQuality: rCare,
        overallRating: overall,
        comment: clampStr(rComment, BLUEPRINT_LIMITS.reviewCommentMax),
        moderationStatus: 'Published',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setReviewBooking(null);
      setRComment('');
      setActionMsg('Thank you. Your structured nurse review is now published.');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'reviews');
    }
  };

  const handleSubmitComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || cDesc.trim().length < 10) return;
    setCBusy(true);
    try {
      const linkedBooking = bookings.find((b) => b.id === cBookingId);
      const ref = await addDoc(collection(db, 'complaints'), {
        reporterId: firebaseUser.uid,
        reporterName: clampStr(userAccount?.displayName || 'Family Member', 100),
        reporterRole: 'family',
        subjectUserId: linkedBooking?.nurseOwnerId || '',
        subjectName: linkedBooking?.nurseName || '',
        bookingId: cBookingId || '',
        category: cCategory,
        description: clampStr(cDesc, BLUEPRINT_LIMITS.complaintDescMax),
        evidenceSummary: clampStr(cEvidence, 600),
        status: 'Submitted',
        escalated: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await recordAuditLog({
        actorRole: 'family',
        action: 'SUBMIT_COMPLAINT',
        targetType: 'complaints',
        targetId: ref.id,
        details: `Submitted ${cCategory} report.`,
      });
      setCDesc('');
      setCEvidence('');
      setCBookingId('');
      setActionMsg('Complaint submitted. Platform administrators will review and respond.');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'complaints');
    } finally {
      setCBusy(false);
    }
  };

  const markNotificationRead = async (n: NotificationItem) => {
    if (!n.id || n.read) return;
    try {
      await updateDoc(doc(db, 'notifications', n.id), { read: true });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `notifications/${n.id}`);
    }
  };

  const tabs: { id: FamilyTab; label: string }[] = [
    { id: 'overview', label: 'Overview & SOS' },
    { id: 'patients', label: `Patients (${patients.length})` },
    { id: 'schedule', label: `Bookings & Calendar (${bookings.length})` },
    { id: 'reports', label: `Care Reports (${careReports.length})` },
    { id: 'messages', label: 'Messages' },
    { id: 'payments', label: 'Payments & Receipts' },
    { id: 'safety', label: 'Reviews & Complaints' },
  ];

  return (
    <div className="space-y-6">
      {/* Sub-navigation bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === t.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onGoToDiscover}
          className="px-4 py-2 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          Find & Book a Nurse
        </button>
      </div>

      {actionMsg && (
        <div className="flex items-center justify-between gap-3 p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900">
          <span>{actionMsg}</span>
          <button type="button" onClick={() => setActionMsg('')} className="text-emerald-800 hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {pendingInvitesForMe.length > 0 && (
        <div className="bg-white border border-amber-300 rounded-xl p-4 space-y-2">
          <div className="text-sm font-semibold text-slate-900">
            Pending Family Care Invitations
          </div>
          {pendingInvitesForMe.map((inv) => (
            <div key={inv.id} className="flex flex-wrap items-center justify-between gap-3 text-xs pt-1">
              <span className="text-slate-700">
                You were invited as <strong className="font-semibold">{inv.permissionLevel}</strong> for{' '}
                <strong className="font-semibold">{inv.patientName}</strong>.
              </span>
              <button
                type="button"
                onClick={() => handleAcceptInvite(inv)}
                className="px-3 py-1.5 bg-[#0F766E] text-white font-medium rounded-lg"
              >
                Accept Care Access
              </button>
            </div>
          ))}
        </div>
      )}

      {/* TAB 1: OVERVIEW & SOS */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Patient Profiles', val: patients.length },
              { label: 'Active Arrangements', val: activeBookings.length },
              { label: 'Daily Care Reports', val: careReports.length },
              { label: 'Unread Alerts', val: notifications.filter((n) => !n.read).length },
            ].map((kpi) => (
              <div key={kpi.label} className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="text-xs text-slate-500">{kpi.label}</div>
                <div className="text-2xl font-mono tabular-nums font-semibold text-slate-900 mt-1">
                  {kpi.val}
                </div>
              </div>
            ))}
          </div>

          <div className="grid lg:grid-cols-12 gap-6">
            {/* Emergency SOS & Clinical Boundary Panel */}
            <div className="lg:col-span-5 bg-white border border-red-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center gap-2 text-red-700">
                <ShieldAlert className="w-5 h-5" />
                <h3 className="text-base font-semibold text-slate-900">
                  Emergency SOS & Medical Contacts
                </h3>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                CareNest coordinates routine in-home nursing support. For acute chest pain, breathing
                distress, severe falls, or unresponsiveness, contact emergency services immediately.
              </p>
              <div className="flex flex-wrap gap-2">
                <a
                  href="tel:999"
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-red-700 hover:bg-red-800 text-white text-xs font-medium rounded-lg"
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                  Call Emergency (999)
                </a>
                <a
                  href="tel:16263"
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-medium rounded-lg"
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                  Health Helpline (16263)
                </a>
              </div>
              {patients.length > 0 && (
                <div className="border-t border-slate-100 pt-3 space-y-2 text-xs">
                  <div className="font-medium text-slate-900">Saved Patient Contacts</div>
                  {patients.map((p) => (
                    <div key={p.id} className="flex items-center justify-between gap-2 text-slate-600">
                      <span>
                        {p.fullName} ({p.emergencyContactName})
                      </span>
                      <a
                        href={`tel:${p.emergencyContactPhone}`}
                        className="font-mono tabular-nums text-[#0F766E] hover:underline"
                      >
                        {p.emergencyContactPhone}
                      </a>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Notifications Feed */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-[#0F766E]" />
                  <h3 className="text-base font-semibold text-slate-900">Recent Notifications</h3>
                </div>
              </div>
              {notifications.length === 0 ? (
                <p className="text-sm text-slate-500 py-6 text-center">
                  Notifications for booking confirmations, nurse clock-ins, and receipts appear here.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {notifications.slice(0, 6).map((n) => (
                    <div
                      key={n.id}
                      onClick={() => markNotificationRead(n)}
                      className={`py-3 flex items-start justify-between gap-4 cursor-pointer ${
                        n.read ? 'opacity-65' : ''
                      }`}
                    >
                      <div>
                        <div className="text-sm font-medium text-slate-900">{n.title}</div>
                        <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
                      </div>
                      <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap shrink-0">
                        {n.read ? 'Read' : 'Unread'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PATIENTS & FAMILY ACCESS */}
      {tab === 'patients' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-serif text-2xl font-semibold text-slate-900">
                Patient Profiles & Family Permissions
              </h2>
              <p className="text-sm text-slate-600 mt-0.5">
                Maintain medical history, allergies, clinician-confirmed medication schedules, and
                permitted family access.
              </p>
            </div>
            <button
              type="button"
              onClick={openNewPatientModal}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-medium rounded-lg"
            >
              <Plus className="w-4 h-4" />
              Add Patient Profile
            </button>
          </div>

          {patients.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
              <p className="text-sm text-slate-600">
                You haven&apos;t added a patient profile yet. Create one to book verified nurses and
                coordinate care logs.
              </p>
              <button
                type="button"
                onClick={openNewPatientModal}
                className="px-4 py-2 bg-[#0F766E] text-white text-xs font-medium rounded-lg"
              >
                Create First Patient Profile
              </button>
            </div>
          ) : (
            <div className="grid lg:grid-cols-2 gap-6">
              {patients.map((p) => {
                const isOwner = p.ownerId === firebaseUser?.uid;
                const isCareManager =
                  isOwner ||
                  (firebaseUser?.email && p.careManagerEmails.includes(firebaseUser.email));
                return (
                  <div key={p.id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <h3 className="text-lg font-semibold text-slate-900">{p.fullName}</h3>
                        <div className="text-xs text-slate-500 mt-0.5">
                          Age {p.age} · {p.gender} · {p.area}, {p.city} · {p.preferredLanguage}
                        </div>
                      </div>
                      <span className="text-xs font-medium text-[#0F766E]">
                        {isOwner ? 'Owner' : isCareManager ? 'Care Manager' : 'View Only'}
                      </span>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-3 text-xs border-t border-slate-100 pt-3">
                      <div>
                        <span className="text-slate-500">Conditions:</span>{' '}
                        <span className="text-slate-900 font-medium">
                          {p.conditions.join(', ') || 'None listed'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500">Allergies:</span>{' '}
                        <span className="text-red-700 font-medium">
                          {p.allergies.join(', ') || 'No known allergies'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500">Emergency Contact:</span>{' '}
                        <span className="text-slate-900">
                          {p.emergencyContactName} ({p.emergencyContactPhone})
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500">Doctor:</span>{' '}
                        <span className="text-slate-900">
                          {p.doctorName || 'Not specified'} {p.doctorPhone ? `(${p.doctorPhone})` : ''}
                        </span>
                      </div>
                    </div>

                    {p.medications.length > 0 && (
                      <div className="border-t border-slate-100 pt-3 space-y-1.5">
                        <div className="text-xs font-semibold text-slate-900">
                          Medication Schedule (Clinician-Confirmed)
                        </div>
                        {p.medications.map((m, idx) => (
                          <div key={idx} className="text-xs text-slate-600 flex justify-between">
                            <span>
                              {m.name} — {m.dosage}
                            </span>
                            <span className="font-mono tabular-nums text-slate-500">
                              {m.scheduleTime}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Permitted Family Access */}
                    <div className="border-t border-slate-100 pt-3 space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900">Shared Family Access</span>
                        {isOwner && (
                          <button
                            type="button"
                            onClick={() => setInvitePatient(p)}
                            className="inline-flex items-center gap-1 text-[#0F766E] font-medium hover:underline"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            Invite Member
                          </button>
                        )}
                      </div>
                      {p.careManagerEmails.length === 0 && p.viewerEmails.length === 0 ? (
                        <p className="text-slate-500">Only primary family owner has access.</p>
                      ) : (
                        <div className="space-y-1">
                          {p.careManagerEmails.map((em) => (
                            <div key={em} className="flex items-center justify-between text-slate-700">
                              <span>{em} · Care Manager</span>
                              {isOwner && (
                                <button
                                  type="button"
                                  onClick={() => handleRevokeAccess(p, em, 'Care Manager')}
                                  className="text-red-700 hover:underline"
                                >
                                  Revoke
                                </button>
                              )}
                            </div>
                          ))}
                          {p.viewerEmails.map((em) => (
                            <div key={em} className="flex items-center justify-between text-slate-700">
                              <span>{em} · View Only</span>
                              {isOwner && (
                                <button
                                  type="button"
                                  onClick={() => handleRevokeAccess(p, em, 'View Only')}
                                  className="text-red-700 hover:underline"
                                >
                                  Revoke
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {isCareManager && (
                      <div className="pt-2 border-t border-slate-100 flex justify-end">
                        <button
                          type="button"
                          onClick={() => openEditPatientModal(p)}
                          className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                        >
                          Edit Patient Record
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: BOOKINGS, SCHEDULE & ATTENDANCE */}
      {tab === 'schedule' && (
        <div className="space-y-6">
          <ShiftCalendar bookings={bookings} perspective="family" />

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">
              All Care Bookings & Attendance History
            </h3>
            {bookings.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-500">
                No bookings yet. Browse verified nurses to schedule a shift.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {bookings.map((b) => {
                  const alreadyReviewed = reviews.some((r) => r.bookingId === b.id);
                  return (
                    <div key={b.id} className="py-4 flex flex-wrap items-start justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900">
                          <span>{b.nurseName}</span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-700 font-normal">for {b.patientName}</span>
                        </div>
                        <div className="text-xs text-slate-600 font-mono tabular-nums">
                          {b.date} · {b.startTime}–{b.endTime} ({b.durationHours}h · {b.packageType}) · $
                          {b.totalCost.toFixed(2)}
                        </div>
                        <div className="text-xs text-slate-600">
                          Status: <strong className="text-slate-900">{b.status}</strong> · Payment:{' '}
                          <strong className="text-slate-900">{b.paymentStatus}</strong>
                          {b.rescheduleRequestedDate && (
                            <span className="text-amber-700 ml-2">
                              (Reschedule requested: {b.rescheduleRequestedDate}{' '}
                              {b.rescheduleRequestedStart}–{b.rescheduleRequestedEnd})
                            </span>
                          )}
                        </div>
                        {b.clockInTime && (
                          <div className="text-xs text-emerald-800 font-mono tabular-nums">
                            <Clock className="w-3 h-3 inline mr-1" />
                            Clock-in: {new Date(b.clockInTime).toLocaleTimeString()} ({b.clockInMethod})
                            {b.clockOutTime &&
                              ` · Clock-out: ${new Date(b.clockOutTime).toLocaleTimeString()} (${b.actualMinutes ?? 0} mins recorded)`}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {b.paymentStatus === 'Pending' &&
                          !['Declined', 'Cancelled'].includes(b.status) && (
                            <button
                              type="button"
                              onClick={() => setPaymentBooking(b)}
                              className="px-3 py-1.5 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg"
                            >
                              Pay Now
                            </button>
                          )}
                        {['Pending', 'Accepted'].includes(b.status) && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setRescheduleBooking(b);
                                setReschedDate(b.date);
                                setReschedStart(b.startTime);
                                setReschedEnd(b.endTime);
                              }}
                              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                            >
                              Reschedule
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleBookingStatusAction(
                                  b,
                                  'ReplacementRequested',
                                  'Nurse unavailable; family requested replacement nurse.'
                                )
                              }
                              className="px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg"
                            >
                              Replace Nurse
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleBookingStatusAction(b, 'Cancelled', 'Cancelled by family.')
                              }
                              className="px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg"
                            >
                              Cancel
                            </button>
                          </>
                        )}
                        {b.status === 'Completed' && !alreadyReviewed && (
                          <button
                            type="button"
                            onClick={() => setReviewBooking(b)}
                            className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                          >
                            Rate & Review
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (b.id) setActiveBookingId(b.id);
                            setTab('messages');
                          }}
                          className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
                        >
                          Message
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: CARE REPORTS & MEDICATION REMINDERS */}
      {tab === 'reports' && (
        <div className="space-y-6">
          <div className="p-4 bg-white border border-slate-200 rounded-xl flex items-start gap-3 text-xs text-slate-600">
            <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              <strong>Observation Boundary:</strong> Daily care reports and vital readings below
              record nurse observations during home visits and do not constitute a physician&apos;s
              diagnosis. Medication schedules must always be confirmed by a clinician.
            </span>
          </div>

          {/* Daily Medication Reminder Checklist */}
          {patients.some((p) => p.medications.length > 0) && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <div className="flex items-center gap-2">
                <Pill className="w-4 h-4 text-[#0F766E]" />
                <h3 className="text-base font-semibold text-slate-900">
                  Today&apos;s Medication Reminders
                </h3>
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {patients.flatMap((p) =>
                  p.medications.map((m, idx) => {
                    const key = `${p.id}_${idx}`;
                    const done = Boolean(checkedMeds[key]);
                    return (
                      <label
                        key={key}
                        className={`flex items-start gap-2.5 p-3 border rounded-lg cursor-pointer text-xs ${
                          done ? 'border-emerald-300 bg-emerald-50/50' : 'border-slate-200'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={done}
                          onChange={() =>
                            setCheckedMeds((prev) => ({ ...prev, [key]: !prev[key] }))
                          }
                          className="mt-0.5 accent-[#0F766E]"
                        />
                        <div>
                          <div className="font-semibold text-slate-900">
                            {m.name} ({m.dosage})
                          </div>
                          <div className="text-slate-600">
                            {p.fullName} · <span className="font-mono">{m.scheduleTime}</span>
                          </div>
                        </div>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* Nurse Care Reports */}
          <div className="space-y-4">
            <h3 className="text-base font-semibold text-slate-900">
              Nurse Daily Care Reports ({careReports.length})
            </h3>
            {careReports.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
                No daily care reports logged yet. Reports submitted by nurses during shifts appear
                here automatically.
              </div>
            ) : (
              careReports.map((rep) => (
                <article
                  key={rep.id}
                  className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div>
                      <h4 className="text-base font-semibold text-slate-900">
                        {rep.patientName} — Daily Care Update
                      </h4>
                      <div className="text-xs text-slate-500">
                        Logged by {rep.nurseName} ·{' '}
                        <span className="font-mono tabular-nums">{rep.reportDate}</span>
                      </div>
                    </div>
                    <span className="text-xs font-medium text-[#0F766E]">
                      Nurse Observation Log
                    </span>
                  </div>

                  <div className="grid sm:grid-cols-3 gap-4 text-xs">
                    <div>
                      <div className="text-slate-500">General Condition</div>
                      <div className="font-medium text-slate-900 mt-0.5">{rep.generalCondition}</div>
                    </div>
                    <div>
                      <div className="text-slate-500">Activities & Mobility</div>
                      <div className="font-medium text-slate-900 mt-0.5">{rep.activities}</div>
                    </div>
                    <div>
                      <div className="text-slate-500">Food & Fluid Intake</div>
                      <div className="font-medium text-slate-900 mt-0.5">{rep.foodFluidIntake}</div>
                    </div>
                  </div>

                  {(rep.bloodPressure || rep.bloodGlucose || rep.temperature || rep.weight) && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs">
                      <div>
                        <span className="text-slate-500">Blood Pressure</span>
                        <div className="font-mono tabular-nums font-semibold text-slate-900">
                          {rep.bloodPressure || '—'}
                        </div>
                      </div>
                      <div>
                        <span className="text-slate-500">Blood Glucose</span>
                        <div className="font-mono tabular-nums font-semibold text-slate-900">
                          {rep.bloodGlucose || '—'}
                        </div>
                      </div>
                      <div>
                        <span className="text-slate-500">Temperature</span>
                        <div className="font-mono tabular-nums font-semibold text-slate-900">
                          {rep.temperature || '—'}
                        </div>
                      </div>
                      <div>
                        <span className="text-slate-500">Weight</span>
                        <div className="font-mono tabular-nums font-semibold text-slate-900">
                          {rep.weight || '—'}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="text-xs text-slate-600 space-y-1">
                    <div>
                      <strong className="text-slate-800">Tasks Completed:</strong>{' '}
                      {rep.tasksCompleted.join(', ') || 'Routine care'}
                    </div>
                    <div>
                      <strong className="text-slate-800">Medications Checked:</strong>{' '}
                      {rep.medicationsAdministered.join(', ') || 'None logged'}
                    </div>
                    {rep.observationsNote && (
                      <div>
                        <strong className="text-slate-800">Notes:</strong> {rep.observationsNote}
                      </div>
                    )}
                  </div>
                </article>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 5: MESSAGES */}
      {tab === 'messages' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-4 space-y-2">
            <h3 className="text-sm font-semibold text-slate-900 px-2 pb-2 border-b border-slate-100">
              Booking Conversations
            </h3>
            {bookings.length === 0 ? (
              <p className="text-xs text-slate-500 p-3">
                Conversations unlock once you submit a booking request.
              </p>
            ) : (
              bookings.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => b.id && setActiveBookingId(b.id)}
                  className={`w-full text-left p-3 rounded-lg border text-xs transition-colors ${
                    selectedChatBooking?.id === b.id
                      ? 'border-[#0F766E] bg-[#0F766E]/5'
                      : 'border-slate-100 hover:bg-slate-50'
                  }`}
                >
                  <div className="font-semibold text-slate-900">{b.nurseName}</div>
                  <div className="text-slate-600">
                    {b.patientName} · <span className="font-mono">{b.date}</span>
                  </div>
                </button>
              ))
            )}
          </div>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 flex flex-col min-h-[420px]">
            {!selectedChatBooking ? (
              <div className="flex-1 flex items-center justify-center text-sm text-slate-500">
                Select a booking to view messages.
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {selectedChatBooking.nurseName} — {selectedChatBooking.patientName}
                    </div>
                    <div className="text-xs text-slate-500 font-mono">
                      Shift {selectedChatBooking.date} ({selectedChatBooking.startTime}–
                      {selectedChatBooking.endTime})
                    </div>
                  </div>
                  <MessageSquare className="w-4 h-4 text-[#0F766E]" />
                </div>

                <div className="flex-1 space-y-3 overflow-y-auto max-h-80 pr-1">
                  {chatMessages.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-8">
                      No messages yet. Share arrival instructions or daily preferences securely.
                    </p>
                  ) : (
                    chatMessages.map((m) => {
                      const mine = m.senderId === firebaseUser?.uid;
                      return (
                        <div
                          key={m.id}
                          className={`p-3 rounded-lg max-w-[80%] text-xs space-y-1 ${
                            mine
                              ? 'ml-auto bg-[#0F766E] text-white'
                              : 'bg-slate-100 text-slate-900'
                          }`}
                        >
                          <div className="font-semibold opacity-90">
                            {m.senderName} ({m.senderRole})
                          </div>
                          <p className="leading-relaxed">{m.body}</p>
                          {m.attachmentLabel && (
                            <div className="pt-1 text-[11px] underline opacity-90">
                              <FileText className="w-3 h-3 inline mr-1" />
                              Shared instruction: {m.attachmentLabel}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                <form onSubmit={handleSendMessage} className="pt-4 mt-4 border-t border-slate-100 space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={msgText}
                      onChange={(e) => setMsgText(e.target.value)}
                      placeholder="Write a care coordination message..."
                      className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg whitespace-nowrap shrink-0"
                    >
                      Send
                    </button>
                  </div>
                  <input
                    type="text"
                    value={msgAttachment}
                    onChange={(e) => setMsgAttachment(e.target.value)}
                    placeholder="Optional care document or prescription label (e.g. Updated Insulin Chart PDF)"
                    className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                  />
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 6: PAYMENTS & RECEIPTS */}
      {tab === 'payments' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Payment History & Receipts
              </h3>
              <p className="text-xs text-slate-500">
                Transparent hourly charges, coordination fee, package discounts, and printable receipts.
              </p>
            </div>
            <CreditCard className="w-5 h-5 text-[#0F766E]" />
          </div>

          {bookings.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">No payment records yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 pr-4">Date</th>
                    <th className="py-2.5 pr-4">Patient / Nurse</th>
                    <th className="py-2.5 pr-4">Plan</th>
                    <th className="py-2.5 pr-4 text-right">Total</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bookings.map((b) => (
                    <tr key={b.id}>
                      <td className="py-3 pr-4 font-mono tabular-nums">{b.date}</td>
                      <td className="py-3 pr-4">
                        <div className="font-medium text-slate-900">{b.patientName}</div>
                        <div className="text-slate-500">{b.nurseName}</div>
                      </td>
                      <td className="py-3 pr-4">{b.packageType}</td>
                      <td className="py-3 pr-4 text-right font-mono tabular-nums font-semibold">
                        ${b.totalCost.toFixed(2)}
                      </td>
                      <td className="py-3 pr-4">
                        <span
                          className={`font-medium ${
                            b.paymentStatus === 'Paid'
                              ? 'text-emerald-700'
                              : b.paymentStatus === 'Refunded'
                              ? 'text-slate-600'
                              : 'text-amber-700'
                          }`}
                        >
                          {b.paymentStatus}
                        </span>
                      </td>
                      <td className="py-3 text-right space-x-2">
                        {b.paymentStatus === 'Pending' &&
                          !['Declined', 'Cancelled'].includes(b.status) && (
                            <button
                              type="button"
                              onClick={() => setPaymentBooking(b)}
                              className="px-3 py-1 bg-[#0F766E] text-white rounded-md font-medium"
                            >
                              Pay
                            </button>
                          )}
                        <button
                          type="button"
                          onClick={() => setReceiptBooking(b)}
                          className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-md font-medium"
                        >
                          Receipt
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 7: REVIEWS & COMPLAINTS */}
      {tab === 'safety' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700" />
              <h3 className="text-base font-semibold text-slate-900">
                Report a Nurse or Submit a Complaint
              </h3>
            </div>
            <form onSubmit={handleSubmitComplaint} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                <select
                  value={cCategory}
                  onChange={(e) => setCCategory(e.target.value as ComplaintCategory)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Safety Concern">Safety Concern</option>
                  <option value="Missed Shift">Missed Shift</option>
                  <option value="Misconduct">Misconduct / Unprofessional Behaviour</option>
                  <option value="Billing Dispute">Billing Dispute</option>
                  <option value="Platform Issue">Platform Issue</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Related Booking (Optional)
                </label>
                <select
                  value={cBookingId}
                  onChange={(e) => setCBookingId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">General complaint</option>
                  {bookings.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.date} — {b.nurseName} ({b.patientName})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Detailed Description
                </label>
                <textarea
                  rows={3}
                  required
                  minLength={10}
                  value={cDesc}
                  onChange={(e) => setCDesc(e.target.value)}
                  placeholder="Describe the incident, timestamps, and what resolution is needed..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Evidence Reference / Summary (Optional)
                </label>
                <input
                  type="text"
                  value={cEvidence}
                  onChange={(e) => setCEvidence(e.target.value)}
                  placeholder="e.g. Shift log discrepancy or message timestamp"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={cBusy}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
              >
                {cBusy ? 'Submitting...' : 'Submit Report to Oversight'}
              </button>
            </form>
          </div>

          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">
              Submitted Complaints & Status ({complaints.length})
            </h3>
            {complaints.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">No complaints submitted.</p>
            ) : (
              <div className="space-y-3">
                {complaints.map((c) => (
                  <div key={c.id} className="border border-slate-200 rounded-lg p-3.5 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-900">{c.category}</span>
                      <span className="font-medium text-[#0F766E]">{c.status}</span>
                    </div>
                    <p className="text-slate-700">{c.description}</p>
                    {c.adminResolutionNote && (
                      <div className="pt-1.5 border-t border-slate-100 text-slate-600">
                        <strong className="text-slate-900">Admin Note:</strong>{' '}
                        {c.adminResolutionNote}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* PATIENT PROFILE MODAL */}
      {patientModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[92vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-serif text-xl font-semibold text-slate-900">
                {editingPatient ? 'Edit Patient Care Profile' : 'Add Older Adult Patient Profile'}
              </h3>
              <button
                type="button"
                onClick={() => setPatientModalOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSavePatient} className="space-y-4 text-xs">
              <div className="grid sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">Full Name</label>
                  <input
                    required
                    value={pName}
                    onChange={(e) => setPName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Age</label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={125}
                    value={pAge}
                    onChange={(e) => setPAge(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Gender</label>
                  <select
                    value={pGender}
                    onChange={(e) => setPGender(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option>Female</option>
                    <option>Male</option>
                    <option>Prefer not to say</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Service Area</label>
                  <input
                    required
                    value={pArea}
                    onChange={(e) => setPArea(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">City</label>
                  <input
                    required
                    value={pCity}
                    onChange={(e) => setPCity(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Residential Address</label>
                <input
                  required
                  value={pAddress}
                  onChange={(e) => setPAddress(e.target.value)}
                  placeholder="House, Road, Sector / Block"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Primary Family Contact</label>
                  <input
                    required
                    value={pPrimaryName}
                    onChange={(e) => setPPrimaryName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Primary Contact Phone</label>
                  <input
                    required
                    value={pPrimaryPhone}
                    onChange={(e) => setPPrimaryPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Emergency Contact Name</label>
                  <input
                    required
                    value={pEmergencyName}
                    onChange={(e) => setPEmergencyName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Emergency Phone</label>
                  <input
                    required
                    value={pEmergencyPhone}
                    onChange={(e) => setPEmergencyPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Preferred Language</label>
                  <input
                    required
                    value={pLanguage}
                    onChange={(e) => setPLanguage(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Existing Conditions (comma-separated)
                  </label>
                  <input
                    value={pConditions}
                    onChange={(e) => setPConditions(e.target.value)}
                    placeholder="Hypertension, Type 2 Diabetes"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Known Allergies (comma-separated)
                  </label>
                  <input
                    value={pAllergies}
                    onChange={(e) => setPAllergies(e.target.value)}
                    placeholder="Penicillin, Peanuts"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Doctor Name</label>
                    <input
                      value={pDoctorName}
                      onChange={(e) => setPDoctorName(e.target.value)}
                      className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Doctor Phone</label>
                    <input
                      value={pDoctorPhone}
                      onChange={(e) => setPDoctorPhone(e.target.value)}
                      className="w-full px-2.5 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Medical History & Previous Surgeries
                </label>
                <textarea
                  rows={2}
                  value={pMedicalHistory}
                  onChange={(e) => setPMedicalHistory(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              {/* Medication Schedule Builder */}
              <div className="border border-slate-200 rounded-lg p-3 space-y-2 bg-slate-50/50">
                <div className="font-semibold text-slate-900">
                  Clinician-Confirmed Medications & Dosage Schedule
                </div>
                {pMeds.map((m, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded px-2.5 py-1.5">
                    <span>
                      <strong>{m.name}</strong> · {m.dosage} · {m.scheduleTime}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPMeds((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-red-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                <div className="grid grid-cols-4 gap-2 pt-1">
                  <input
                    value={medName}
                    onChange={(e) => setMedName(e.target.value)}
                    placeholder="Medicine name"
                    className="px-2.5 py-1.5 border border-slate-200 rounded bg-white"
                  />
                  <input
                    value={medDosage}
                    onChange={(e) => setMedDosage(e.target.value)}
                    placeholder="Dosage (e.g. 5mg)"
                    className="px-2.5 py-1.5 border border-slate-200 rounded bg-white"
                  />
                  <input
                    value={medTime}
                    onChange={(e) => setMedTime(e.target.value)}
                    placeholder="08:00 AM"
                    className="px-2.5 py-1.5 border border-slate-200 rounded bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!medName.trim()) return;
                      setPMeds((prev) => [
                        ...prev,
                        { name: medName.trim(), dosage: medDosage.trim() || 'As prescribed', scheduleTime: medTime.trim() },
                      ]);
                      setMedName('');
                      setMedDosage('');
                    }}
                    className="px-3 py-1.5 bg-slate-900 text-white rounded font-medium"
                  >
                    Add Med
                  </button>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Care Preferences & General Notes for Nurse
                </label>
                <textarea
                  rows={2}
                  value={pGeneralNotes}
                  onChange={(e) => setPGeneralNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  required
                  checked={pConsent}
                  onChange={(e) => setPConsent(e.target.checked)}
                  className="mt-0.5 accent-[#0F766E]"
                />
                <span>
                  I confirm patient consent or legal authority to record and share this care
                  information with assigned CareNest nurses and authorized family members.
                </span>
              </label>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPatientModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 text-slate-700 rounded-lg font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={pBusy}
                  className="px-5 py-2 bg-[#0F766E] text-white rounded-lg font-medium"
                >
                  {pBusy ? 'Saving...' : 'Save Patient Profile'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* INVITE FAMILY MODAL */}
      {invitePatient && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-lg font-semibold text-slate-900">
                Invite Family Member — {invitePatient.fullName}
              </h3>
              <button type="button" onClick={() => setInvitePatient(null)}>
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <form onSubmit={handleInviteFamily} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Relative&apos;s Email</label>
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="sibling@gmail.com"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Permission Level</label>
                <select
                  value={inviteLevel}
                  onChange={(e) => setInviteLevel(e.target.value as PermissionLevel)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Care Manager">Care Manager (Edit notes, meds & book nurses)</option>
                  <option value="View Only">View Only (Read schedule, reports & vitals)</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setInvitePatient(null)}
                  className="px-4 py-2 bg-slate-100 rounded-lg font-medium"
                >
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 bg-[#0F766E] text-white rounded-lg font-medium">
                  Grant Access
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PAYMENT MODAL */}
      {paymentBooking && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-serif text-xl font-semibold text-slate-900">Confirm Shift Payment</h3>
            <div className="text-xs text-slate-600 space-y-1 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
              <div className="flex justify-between">
                <span>Nurse</span>
                <span className="font-medium text-slate-900">{paymentBooking.nurseName}</span>
              </div>
              <div className="flex justify-between">
                <span>Shift</span>
                <span className="font-mono tabular-nums">
                  {paymentBooking.date} ({paymentBooking.durationHours}h)
                </span>
              </div>
              <div className="flex justify-between font-semibold text-sm text-slate-900 pt-2 border-t border-slate-200">
                <span>Total Due</span>
                <span className="font-mono tabular-nums">${paymentBooking.totalCost.toFixed(2)}</span>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Payment Method</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option>Card (Visa / Mastercard)</option>
                <option>Mobile Wallet (bKash / Nagad)</option>
                <option>Local Bank Transfer</option>
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPaymentBooking(null)}
                className="px-4 py-2 text-xs bg-slate-100 rounded-lg font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmPayment}
                className="px-4 py-2 text-xs bg-[#0F766E] text-white rounded-lg font-medium"
              >
                Confirm & Pay ${paymentBooking.totalCost.toFixed(2)}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PRINTABLE RECEIPT MODAL */}
      {receiptBooking && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <div className="font-serif text-xl font-semibold text-slate-900">CareNest Receipt</div>
                <div className="text-[11px] font-mono text-slate-500">REF: {receiptBooking.id}</div>
              </div>
              <button type="button" onClick={() => setReceiptBooking(null)} className="no-print">
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Patient</span>
                <span className="font-medium">{receiptBooking.patientName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Nurse</span>
                <span className="font-medium">{receiptBooking.nurseName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Shift Date & Hours</span>
                <span className="font-mono tabular-nums">
                  {receiptBooking.date} · {receiptBooking.startTime}–{receiptBooking.endTime}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Hourly Base</span>
                <span className="font-mono tabular-nums">
                  ${(receiptBooking.hourlyRate * receiptBooking.durationHours).toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Coordination Fee</span>
                <span className="font-mono tabular-nums">${receiptBooking.serviceFee.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Package Discount</span>
                <span className="font-mono tabular-nums">-${receiptBooking.discountAmount.toFixed(2)}</span>
              </div>
              <div className="flex justify-between font-semibold text-sm pt-2 border-t border-slate-200">
                <span>Total ({receiptBooking.paymentStatus})</span>
                <span className="font-mono tabular-nums">${receiptBooking.totalCost.toFixed(2)}</span>
              </div>
              {receiptBooking.paymentMethod && (
                <div className="text-slate-500 pt-1">Method: {receiptBooking.paymentMethod}</div>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg"
              >
                <Printer className="w-3.5 h-3.5" />
                Print / Save PDF
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RESCHEDULE MODAL */}
      {rescheduleBooking && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-serif text-lg font-semibold text-slate-900">Request Shift Reschedule</h3>
            <form onSubmit={handleSendReschedule} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">New Preferred Date</label>
                <input
                  type="date"
                  required
                  value={reschedDate}
                  onChange={(e) => setReschedDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Start</label>
                  <input
                    type="time"
                    required
                    value={reschedStart}
                    onChange={(e) => setReschedStart(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">End</label>
                  <input
                    type="time"
                    required
                    value={reschedEnd}
                    onChange={(e) => setReschedEnd(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRescheduleBooking(null)}
                  className="px-4 py-2 bg-slate-100 rounded-lg font-medium"
                >
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 bg-[#0F766E] text-white rounded-lg font-medium">
                  Send Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* STRUCTURED REVIEW MODAL */}
      {reviewBooking && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-lg font-semibold text-slate-900">
                Rate {reviewBooking.nurseName}
              </h3>
              <button type="button" onClick={() => setReviewBooking(null)}>
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <form onSubmit={handleSubmitReview} className="space-y-3 text-xs">
              {[
                { label: 'Professionalism', val: rProf, set: setRProf },
                { label: 'Punctuality', val: rPunct, set: setRPunct },
                { label: 'Communication', val: rComm, set: setRComm },
                { label: 'Care Quality', val: rCare, set: setRCare },
              ].map((dim) => (
                <div key={dim.label} className="flex items-center justify-between">
                  <span className="font-medium text-slate-700">{dim.label}</span>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((score) => (
                      <button
                        key={score}
                        type="button"
                        onClick={() => dim.set(score)}
                        className={`p-1 rounded ${
                          dim.val >= score ? 'text-amber-500' : 'text-slate-300'
                        }`}
                      >
                        <Star className="w-4 h-4 fill-current" />
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <div>
                <label className="block font-medium text-slate-700 mb-1">Written Review</label>
                <textarea
                  required
                  rows={3}
                  value={rComment}
                  onChange={(e) => setRComment(e.target.value)}
                  placeholder="Share how the nurse supported your family member..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReviewBooking(null)}
                  className="px-4 py-2 bg-slate-100 rounded-lg font-medium"
                >
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 bg-[#0F766E] text-white rounded-lg font-medium">
                  Publish Review
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
