import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  FileText,
  MapPin,
  MessageSquare,
  ShieldCheck,
  Upload,
  DollarSign,
  AlertCircle,
  ClipboardCheck,
  X,
} from 'lucide-react';
import {
  addDoc,
  collection,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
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
import { DEFAULT_PLATFORM_SETTINGS } from '../lib/seedData';
import {
  NursePublicProfile,
  NursePrivateProfile,
  NurseDocumentItem,
  Booking,
  PatientProfile,
  CareReport,
  BookingMessage,
  PlatformSetting,
  BLUEPRINT_LIMITS,
} from '../types/carenest';

interface NurseWorkspaceProps {
  myNursePublic: NursePublicProfile | null;
  myNursePrivate: NursePrivateProfile | null;
  bookings: Booking[];
  assignedPatients: PatientProfile[];
  careReports: CareReport[];
  messages: BookingMessage[];
  platformSettings: PlatformSetting;
}

type NurseTab = 'shifts' | 'attendance' | 'care-reports' | 'messages' | 'earnings' | 'profile';

const WEEKDAYS = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

export function NurseWorkspace({
  myNursePublic,
  myNursePrivate,
  bookings,
  assignedPatients,
  careReports,
  messages,
  platformSettings,
}: NurseWorkspaceProps) {
  const { firebaseUser, userAccount } = useAuth();
  const [tab, setTab] = useState<NurseTab>(myNursePublic ? 'shifts' : 'profile');
  const [statusNotice, setStatusNotice] = useState('');

  // Profile form state (split public & private)
  const [displayName, setDisplayName] = useState(
    myNursePublic?.displayName || userAccount?.displayName || ''
  );
  const [bio, setBio] = useState(myNursePublic?.bio || '');
  const [city, setCity] = useState(myNursePublic?.city || 'Dhaka');
  const [serviceArea, setServiceArea] = useState(
    myNursePublic?.serviceArea || DEFAULT_PLATFORM_SETTINGS.serviceAreas[0]
  );
  const [selectedSpecs, setSelectedSpecs] = useState<string[]>(
    myNursePublic?.specialities || ['Elderly Care']
  );
  const [languages, setLanguages] = useState(
    myNursePublic?.languages?.join(', ') || 'English, Bengali'
  );
  const [experienceYears, setExperienceYears] = useState(myNursePublic?.experienceYears ?? 3);
  const [hourlyRate, setHourlyRate] = useState(myNursePublic?.hourlyRate ?? 30);
  const [minHours, setMinHours] = useState(myNursePublic?.minHours ?? 4);
  const [additionalFeeNote, setAdditionalFeeNote] = useState(
    myNursePublic?.additionalFeeNote || ''
  );
  const [available, setAvailable] = useState(myNursePublic?.available ?? true);
  const [preferredDays, setPreferredDays] = useState<string[]>(
    myNursePublic?.preferredDays || ['Sun', 'Mon', 'Tue', 'Wed', 'Thu']
  );
  const [workStart, setWorkStart] = useState(myNursePublic?.workingHoursStart || '08:00');
  const [workEnd, setWorkEnd] = useState(myNursePublic?.workingHoursEnd || '18:00');
  const [certSummary, setCertSummary] = useState(
    myNursePublic?.certificationsSummary?.join(', ') || 'Registered Nurse (RN), BLS Certified'
  );

  // Private PII & Credential state
  const [phone, setPhone] = useState(myNursePrivate?.phone || '');
  const [resAddress, setResAddress] = useState(myNursePrivate?.residentialAddress || '');
  const [dob, setDob] = useState(myNursePrivate?.dateOfBirth || '');
  const [gender, setGender] = useState(myNursePrivate?.gender || '');
  const [emName, setEmName] = useState(myNursePrivate?.emergencyContactName || '');
  const [emPhone, setEmPhone] = useState(myNursePrivate?.emergencyContactPhone || '');
  const [licenseNo, setLicenseNo] = useState(myNursePrivate?.licenseNumber || '');
  const [education, setEducation] = useState(myNursePrivate?.education || '');
  const [docsList, setDocsList] = useState<NurseDocumentItem[]>(myNursePrivate?.documents || []);
  const [profileBusy, setProfileBusy] = useState(false);

  // Attendance GPS consent
  const [gpsConsent, setGpsConsent] = useState(false);
  const [clockBusyId, setClockBusyId] = useState<string | null>(null);

  // Daily care report modal/form
  const [reportBookingId, setReportBookingId] = useState('');
  const [repCondition, setRepCondition] = useState('');
  const [repActivities, setRepActivities] = useState('');
  const [repIntake, setRepIntake] = useState('');
  const [repTasks, setRepTasks] = useState('Medication check, Hygiene support, Mobility walk');
  const [repMeds, setRepMeds] = useState('');
  const [repBP, setRepBP] = useState('');
  const [repGlucose, setRepGlucose] = useState('');
  const [repTemp, setRepTemp] = useState('');
  const [repWeight, setRepWeight] = useState('');
  const [repNotes, setRepNotes] = useState('');
  const [repBusy, setRepBusy] = useState(false);

  // Messaging
  const [activeChatBookingId, setActiveChatBookingId] = useState('');
  const [chatInput, setChatInput] = useState('');

  // Inspect patient modal
  const [inspectPatient, setInspectPatient] = useState<PatientProfile | null>(null);

  useEffect(() => {
    if (myNursePublic) {
      setDisplayName(myNursePublic.displayName);
      setBio(myNursePublic.bio || '');
      setCity(myNursePublic.city);
      setServiceArea(myNursePublic.serviceArea);
      setSelectedSpecs(myNursePublic.specialities);
      setLanguages(myNursePublic.languages.join(', '));
      setExperienceYears(myNursePublic.experienceYears);
      setHourlyRate(myNursePublic.hourlyRate);
      setMinHours(myNursePublic.minHours);
      setAdditionalFeeNote(myNursePublic.additionalFeeNote || '');
      setAvailable(myNursePublic.available);
      setPreferredDays(myNursePublic.preferredDays);
      setWorkStart(myNursePublic.workingHoursStart);
      setWorkEnd(myNursePublic.workingHoursEnd);
      setCertSummary((myNursePublic.certificationsSummary || []).join(', '));
    }
  }, [myNursePublic]);

  useEffect(() => {
    if (myNursePrivate) {
      setPhone(myNursePrivate.phone || '');
      setResAddress(myNursePrivate.residentialAddress || '');
      setDob(myNursePrivate.dateOfBirth || '');
      setGender(myNursePrivate.gender || '');
      setEmName(myNursePrivate.emergencyContactName || '');
      setEmPhone(myNursePrivate.emergencyContactPhone || '');
      setLicenseNo(myNursePrivate.licenseNumber || '');
      setEducation(myNursePrivate.education || '');
      setDocsList(myNursePrivate.documents || []);
    }
  }, [myNursePrivate]);

  const serviceAreas = platformSettings.serviceAreas?.length
    ? platformSettings.serviceAreas
    : DEFAULT_PLATFORM_SETTINGS.serviceAreas;
  const availableSpecialities = platformSettings.specialities?.length
    ? platformSettings.specialities
    : DEFAULT_PLATFORM_SETTINGS.specialities;

  const pendingRequests = useMemo(
    () => bookings.filter((b) => b.status === 'Pending'),
    [bookings]
  );

  const activeOrUpcoming = useMemo(
    () => bookings.filter((b) => ['Accepted', 'InProgress'].includes(b.status)),
    [bookings]
  );

  const completedShifts = useMemo(
    () => bookings.filter((b) => b.status === 'Completed'),
    [bookings]
  );

  const earningsStats = useMemo(() => {
    const gross = completedShifts.reduce(
      (sum, b) => sum + b.hourlyRate * b.durationHours,
      0
    );
    const paid = completedShifts
      .filter((b) => b.paymentStatus === 'Paid')
      .reduce((sum, b) => sum + b.hourlyRate * b.durationHours, 0);
    const totalMinutes = bookings.reduce((sum, b) => sum + (b.actualMinutes || 0), 0);
    return {
      gross,
      paid,
      pending: Math.max(0, gross - paid),
      totalHours: Number((totalMinutes / 60).toFixed(1)),
    };
  }, [completedShifts, bookings]);

  const selectedChatBooking = useMemo(
    () => bookings.find((b) => b.id === activeChatBookingId) || bookings[0] || null,
    [bookings, activeChatBookingId]
  );

  const chatMessages = useMemo(
    () =>
      selectedChatBooking?.id
        ? messages.filter((m) => m.bookingId === selectedChatBooking.id)
        : [],
    [messages, selectedChatBooking]
  );

  const handleSaveNurseProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    if (!firebaseUser.emailVerified) {
      setStatusNotice('Please verify your email address before submitting your nurse profile.');
      return;
    }

    setProfileBusy(true);
    const nurseDocId = myNursePublic?.id || `nurse_${firebaseUser.uid}`;
    const langArr = languages
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, BLUEPRINT_LIMITS.languagesMax);
    const certArr = certSummary
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, BLUEPRINT_LIMITS.certificationsMax);

    try {
      if (myNursePublic) {
        await updateDoc(doc(db, 'nurses_public', nurseDocId), {
          displayName: clampStr(displayName, 100),
          photoUrl: clampStr(userAccount?.photoUrl || '', 500),
          bio: clampStr(bio, BLUEPRINT_LIMITS.bioMax),
          city: clampStr(city, 80),
          serviceArea: clampStr(serviceArea, 120),
          specialities: selectedSpecs.slice(0, BLUEPRINT_LIMITS.specialitiesMax),
          languages: langArr.length ? langArr : ['English'],
          experienceYears: Number(experienceYears),
          hourlyRate: Number(hourlyRate),
          minHours: Number(minHours),
          additionalFeeNote: clampStr(additionalFeeNote, 240),
          available,
          preferredDays: preferredDays.slice(0, 7),
          workingHoursStart: workStart,
          workingHoursEnd: workEnd,
          certificationsSummary: certArr,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'nurses_public', nurseDocId), {
          ownerId: firebaseUser.uid,
          displayName: clampStr(displayName, 100),
          photoUrl: clampStr(userAccount?.photoUrl || '', 500),
          bio: clampStr(bio, BLUEPRINT_LIMITS.bioMax),
          city: clampStr(city, 80),
          serviceArea: clampStr(serviceArea, 120),
          specialities: selectedSpecs.slice(0, BLUEPRINT_LIMITS.specialitiesMax),
          languages: langArr.length ? langArr : ['English'],
          experienceYears: Number(experienceYears),
          hourlyRate: Number(hourlyRate),
          minHours: Number(minHours),
          additionalFeeNote: clampStr(additionalFeeNote, 240),
          available,
          preferredDays: preferredDays.slice(0, 7),
          workingHoursStart: workStart,
          workingHoursEnd: workEnd,
          certificationsSummary: certArr,
          verificationStatus: 'Pending',
          verificationNote: 'Submitted for administrator review.',
          accountStatus: 'Active',
          ratingAvg: 0,
          reviewCount: 0,
          completedShiftsCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (myNursePrivate) {
        await updateDoc(doc(db, 'nurses_private', nurseDocId), {
          email: clampStr(firebaseUser.email || '', 160),
          phone: clampStr(phone, 40),
          residentialAddress: clampStr(resAddress, 250),
          dateOfBirth: clampStr(dob, 20),
          gender: clampStr(gender, 40),
          emergencyContactName: clampStr(emName, 100),
          emergencyContactPhone: clampStr(emPhone, 40),
          licenseNumber: clampStr(licenseNo, 80),
          education: clampStr(education, 300),
          documents: docsList.slice(0, 6),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'nurses_private', nurseDocId), {
          ownerId: firebaseUser.uid,
          email: clampStr(firebaseUser.email || '', 160),
          phone: clampStr(phone, 40),
          residentialAddress: clampStr(resAddress, 250),
          dateOfBirth: clampStr(dob, 20),
          gender: clampStr(gender, 40),
          emergencyContactName: clampStr(emName, 100),
          emergencyContactPhone: clampStr(emPhone, 40),
          licenseNumber: clampStr(licenseNo, 80),
          education: clampStr(education, 300),
          documents: docsList.slice(0, 6),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await recordAuditLog({
        actorRole: 'nurse',
        action: 'SAVE_NURSE_PROFILE',
        targetType: 'nurses_public',
        targetId: nurseDocId,
        details: `Updated public profile and private verification documents (${docsList.length} files).`,
      });
      setStatusNotice(
        myNursePublic?.verificationStatus === 'Verified'
          ? 'Nurse profile and availability updated.'
          : 'Profile & credentials saved and queued for administrator verification.'
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `nurses_public/${nurseDocId}`);
    } finally {
      setProfileBusy(false);
    }
  };

  const handleToggleAvailability = async () => {
    if (!myNursePublic?.id) return;
    const nextVal = !available;
    setAvailable(nextVal);
    try {
      await updateDoc(doc(db, 'nurses_public', myNursePublic.id), {
        available: nextVal,
        updatedAt: serverTimestamp(),
      });
      setStatusNotice(`Availability updated to ${nextVal ? 'Available' : 'Unavailable'}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `nurses_public/${myNursePublic.id}`);
    }
  };

  const handleDocUpload = (e: React.ChangeEvent<HTMLInputElement>, category: string) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const item: NurseDocumentItem = {
      name: clampStr(file.name, 80),
      category,
      reference: `${Math.round(file.size / 1024)} KB · ${file.type || 'document'}`,
      uploadedAt: new Date().toISOString().split('T')[0],
    };
    setDocsList((prev) => [...prev.slice(0, 5), item]);
    e.target.value = '';
  };

  const handleBookingDecision = async (booking: Booking, status: 'Accepted' | 'Declined') => {
    if (!booking.id) return;
    try {
      await updateDoc(doc(db, 'bookings', booking.id), {
        status,
        updatedAt: serverTimestamp(),
      });
      await createInAppNotification({
        recipientId: booking.familyOwnerId,
        title: `Booking ${status}`,
        message: `${booking.nurseName} ${status.toLowerCase()} the ${booking.date} (${booking.startTime}–${booking.endTime}) shift for ${booking.patientName}.`,
        category: 'booking',
      });
      setStatusNotice(`Booking ${status.toLowerCase()}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `bookings/${booking.id}`);
    }
  };

  const handleApproveReschedule = async (booking: Booking) => {
    if (!booking.id || !booking.rescheduleRequestedDate) return;
    const start = booking.rescheduleRequestedStart || booking.startTime;
    const end = booking.rescheduleRequestedEnd || booking.endTime;
    const [sh, sm] = start.split(':').map(Number);
    const [eh, em] = end.split(':').map(Number);
    const hrs = Math.max(1, Number((((eh * 60 + em) - (sh * 60 + sm)) / 60).toFixed(2)));
    try {
      await updateDoc(doc(db, 'bookings', booking.id), {
        date: booking.rescheduleRequestedDate,
        startTime: start,
        endTime: end,
        durationHours: hrs,
        rescheduleRequestedDate: '',
        rescheduleRequestedStart: '',
        rescheduleRequestedEnd: '',
        updatedAt: serverTimestamp(),
      });
      await createInAppNotification({
        recipientId: booking.familyOwnerId,
        title: 'Reschedule Approved',
        message: `${booking.nurseName} confirmed the new shift time: ${booking.rescheduleRequestedDate} (${start}–${end}).`,
        category: 'schedule',
      });
      setStatusNotice('Schedule change confirmed.');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `bookings/${booking.id}`);
    }
  };

  const handleClockIn = async (booking: Booking) => {
    if (!booking.id) return;
    setClockBusyId(booking.id);

    let method = 'Manual Check-In';
    let geoStr = 'Not shared';

    if (gpsConsent && 'geolocation' in navigator) {
      try {
        const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
          navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 5000 })
        );
        method = 'GPS-Assisted';
        geoStr = `${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`;
      } catch {
        method = 'Manual Fallback (GPS unavailable)';
      }
    }

    const now = new Date();
    const [sh, sm] = booking.startTime.split(':').map(Number);
    const scheduledStart = new Date(`${booking.date}T${String(sh).padStart(2, '0')}:${String(sm).padStart(2, '0')}:00`);
    const isLate = now.getTime() - scheduledStart.getTime() > 15 * 60 * 1000;

    try {
      await updateDoc(doc(db, 'bookings', booking.id), {
        status: 'InProgress',
        clockInTime: now.toISOString(),
        clockInMethod: method,
        clockInGeo: geoStr,
        lateFlag: isLate,
        updatedAt: serverTimestamp(),
      });
      await createInAppNotification({
        recipientId: booking.familyOwnerId,
        title: isLate ? 'Nurse Clocked In (Late Arrival)' : 'Nurse Arrived & Clocked In',
        message: `${booking.nurseName} clocked in for ${booking.patientName} at ${now.toLocaleTimeString()} (${method}).`,
        category: 'attendance',
      });
      setStatusNotice(`Clocked in (${method}).`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `bookings/${booking.id}`);
    } finally {
      setClockBusyId(null);
    }
  };

  const handleClockOut = async (booking: Booking) => {
    if (!booking.id) return;
    setClockBusyId(booking.id);
    const now = new Date();
    const startMs = booking.clockInTime ? new Date(booking.clockInTime).getTime() : now.getTime();
    const actualMinutes = Math.max(1, Math.round((now.getTime() - startMs) / 60000));

    try {
      await updateDoc(doc(db, 'bookings', booking.id), {
        status: 'Completed',
        clockOutTime: now.toISOString(),
        clockOutMethod: gpsConsent ? 'GPS-Assisted' : 'Manual Check-Out',
        actualMinutes,
        updatedAt: serverTimestamp(),
      });
      if (myNursePublic?.id) {
        await updateDoc(doc(db, 'nurses_public', myNursePublic.id), {
          completedShiftsCount: (myNursePublic.completedShiftsCount || 0) + 1,
          updatedAt: serverTimestamp(),
        });
      }
      await createInAppNotification({
        recipientId: booking.familyOwnerId,
        title: 'Shift Completed',
        message: `${booking.nurseName} clocked out (${actualMinutes} mins recorded). You can now review the shift.`,
        category: 'attendance',
      });
      setStatusNotice(`Shift completed (${actualMinutes} minutes recorded).`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `bookings/${booking.id}`);
    } finally {
      setClockBusyId(null);
    }
  };

  const handleSubmitCareReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    const booking = bookings.find((b) => b.id === reportBookingId);
    if (!booking?.id) {
      setStatusNotice('Select an active or completed booking to attach this daily care report.');
      return;
    }
    setRepBusy(true);
    try {
      await addDoc(collection(db, 'care_reports'), {
        bookingId: booking.id,
        patientId: booking.patientId,
        patientName: booking.patientName,
        familyOwnerId: booking.familyOwnerId,
        nurseOwnerId: firebaseUser.uid,
        nurseName: booking.nurseName,
        reportDate: new Date().toISOString().split('T')[0],
        generalCondition: clampStr(repCondition, 400),
        activities: clampStr(repActivities, 600),
        foodFluidIntake: clampStr(repIntake, 400),
        tasksCompleted: repTasks
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 15),
        medicationsAdministered: repMeds
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 15),
        bloodPressure: clampStr(repBP, 30),
        bloodGlucose: clampStr(repGlucose, 30),
        temperature: clampStr(repTemp, 30),
        weight: clampStr(repWeight, 30),
        observationsNote: clampStr(repNotes, 1200),
        createdAt: serverTimestamp(),
      });
      await createInAppNotification({
        recipientId: booking.familyOwnerId,
        title: 'Daily Care Report Submitted',
        message: `${booking.nurseName} posted a daily care update and vitals log for ${booking.patientName}.`,
        category: 'care_report',
      });
      setRepCondition('');
      setRepActivities('');
      setRepIntake('');
      setRepMeds('');
      setRepBP('');
      setRepGlucose('');
      setRepTemp('');
      setRepWeight('');
      setRepNotes('');
      setStatusNotice('Daily care report published to family timeline.');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'care_reports');
    } finally {
      setRepBusy(false);
    }
  };

  const handleSendNurseMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !selectedChatBooking?.id || !chatInput.trim()) return;
    try {
      await addDoc(collection(db, 'messages'), {
        bookingId: selectedChatBooking.id,
        familyOwnerId: selectedChatBooking.familyOwnerId,
        nurseOwnerId: selectedChatBooking.nurseOwnerId,
        senderId: firebaseUser.uid,
        senderName: clampStr(myNursePublic?.displayName || userAccount?.displayName || 'Nurse', 100),
        senderRole: 'nurse',
        body: clampStr(chatInput, BLUEPRINT_LIMITS.messageBodyMax),
        createdAt: serverTimestamp(),
      });
      setChatInput('');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'messages');
    }
  };

  const tabs: { id: NurseTab; label: string }[] = [
    { id: 'shifts', label: `Shifts & Requests (${bookings.length})` },
    { id: 'attendance', label: 'Clock-In & Attendance' },
    { id: 'care-reports', label: `Care Reports (${careReports.length})` },
    { id: 'messages', label: 'Messages' },
    { id: 'earnings', label: 'Earnings' },
    { id: 'profile', label: 'Credentials & Profile' },
  ];

  return (
    <div className="space-y-6">
      {/* Verification Status & Availability Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#0F766E]" />
            <span className="text-sm font-semibold text-slate-900">
              Verification Status:{' '}
              <span
                className={
                  myNursePublic?.verificationStatus === 'Verified'
                    ? 'text-emerald-700'
                    : myNursePublic?.verificationStatus === 'Rejected'
                    ? 'text-red-700'
                    : 'text-amber-700'
                }
              >
                {myNursePublic?.verificationStatus || 'Profile Not Submitted'}
              </span>
            </span>
          </div>
          <p className="text-xs text-slate-600">
            {myNursePublic?.verificationNote ||
              'Complete your nursing license details and upload certificates to enter administrator verification.'}
          </p>
        </div>

        {myNursePublic && (
          <button
            type="button"
            onClick={handleToggleAvailability}
            className={`px-4 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              available
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                : 'border-slate-300 bg-slate-100 text-slate-700'
            }`}
          >
            Status: {available ? 'Available for Bookings' : 'Unavailable'} (Click to Toggle)
          </button>
        )}
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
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

      {statusNotice && (
        <div className="flex items-center justify-between p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900">
          <span>{statusNotice}</span>
          <button type="button" onClick={() => setStatusNotice('')} className="hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* TAB 1: SHIFTS & REQUESTS */}
      {tab === 'shifts' && (
        <div className="space-y-6">
          {pendingRequests.length > 0 && (
            <div className="bg-white border border-amber-300 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Pending Booking Requests ({pendingRequests.length})
              </h3>
              <div className="divide-y divide-slate-100">
                {pendingRequests.map((b) => (
                  <div key={b.id} className="py-3 flex flex-wrap items-center justify-between gap-4">
                    <div className="text-xs space-y-0.5">
                      <div className="text-sm font-semibold text-slate-900">{b.patientName}</div>
                      <div className="font-mono tabular-nums text-slate-600">
                        {b.date} · {b.startTime}–{b.endTime} ({b.durationHours}h · ${b.hourlyRate}/hr)
                      </div>
                      {b.notes && <div className="text-slate-600">Notes: {b.notes}</div>}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleBookingDecision(b, 'Accepted')}
                        className="px-3.5 py-1.5 text-xs font-medium bg-[#0F766E] text-white rounded-lg"
                      >
                        Accept Shift
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBookingDecision(b, 'Declined')}
                        className="px-3.5 py-1.5 text-xs font-medium bg-red-50 text-red-700 border border-red-200 rounded-lg"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Reschedule requests */}
          {bookings.some((b) => b.rescheduleRequestedDate) && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">Family Schedule Change Requests</h3>
              {bookings
                .filter((b) => b.rescheduleRequestedDate)
                .map((b) => (
                  <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 text-xs">
                    <span>
                      <strong>{b.patientName}</strong> requested moving {b.date} to{' '}
                      <span className="font-mono">
                        {b.rescheduleRequestedDate} ({b.rescheduleRequestedStart}–
                        {b.rescheduleRequestedEnd})
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleApproveReschedule(b)}
                      className="px-3 py-1.5 bg-[#0F766E] text-white rounded-lg font-medium"
                    >
                      Approve New Time
                    </button>
                  </div>
                ))}
            </div>
          )}

          <ShiftCalendar bookings={bookings} perspective="nurse" />

          {/* Assigned Patients */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">
              Assigned Patients & Care Instructions ({assignedPatients.length})
            </h3>
            {assignedPatients.length === 0 ? (
              <p className="text-sm text-slate-500">
                Patient medical summaries and medication schedules appear here once a family books you.
              </p>
            ) : (
              <div className="grid md:grid-cols-2 gap-4">
                {assignedPatients.map((p) => (
                  <div key={p.id} className="border border-slate-200 rounded-lg p-4 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-slate-900">{p.fullName}</span>
                      <span className="text-slate-500">
                        Age {p.age} · {p.area}
                      </span>
                    </div>
                    <div className="text-slate-600">
                      Conditions: {p.conditions.join(', ') || 'None listed'}
                    </div>
                    <div className="text-red-700 font-medium">
                      Allergies: {p.allergies.join(', ') || 'None'}
                    </div>
                    <button
                      type="button"
                      onClick={() => setInspectPatient(p)}
                      className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-900 rounded-md font-medium"
                    >
                      View Care & Medication Details
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: CLOCK-IN / CLOCK-OUT & ATTENDANCE */}
      {tab === 'attendance' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-slate-900">
                GPS-Assisted Attendance Consent (Optional)
              </div>
              <p className="text-xs text-slate-600">
                Enable only if you consent to share your current coordinates at clock-in. Manual
                timestamp fallback is always available.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={gpsConsent}
                onChange={(e) => setGpsConsent(e.target.checked)}
                className="accent-[#0F766E]"
              />
              Use GPS-assisted check-in
            </label>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">
              Active & Accepted Shifts Ready for Attendance
            </h3>
            {activeOrUpcoming.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">
                No accepted or in-progress shifts right now.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {activeOrUpcoming.map((b) => (
                  <div key={b.id} className="py-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="text-xs space-y-1">
                      <div className="text-sm font-semibold text-slate-900">
                        {b.patientName} · {b.status}
                      </div>
                      <div className="font-mono tabular-nums text-slate-600">
                        Scheduled: {b.date} · {b.startTime}–{b.endTime} ({b.durationHours}h)
                      </div>
                      {b.clockInTime && (
                        <div className="text-emerald-700 font-mono tabular-nums">
                          Clocked in at {new Date(b.clockInTime).toLocaleTimeString()} ({b.clockInMethod})
                          {b.clockInGeo && b.clockInGeo !== 'Not shared' && ` · ${b.clockInGeo}`}
                        </div>
                      )}
                    </div>
                    <div>
                      {b.status === 'Accepted' && (
                        <button
                          type="button"
                          disabled={clockBusyId === b.id}
                          onClick={() => handleClockIn(b)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#0F766E] hover:bg-[#115E59] text-white rounded-lg"
                        >
                          <MapPin className="w-3.5 h-3.5" />
                          {clockBusyId === b.id ? 'Checking in...' : 'Clock In Now'}
                        </button>
                      )}
                      {b.status === 'InProgress' && (
                        <button
                          type="button"
                          disabled={clockBusyId === b.id}
                          onClick={() => handleClockOut(b)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg"
                        >
                          <Clock className="w-3.5 h-3.5" />
                          {clockBusyId === b.id ? 'Recording...' : 'Clock Out & Complete Shift'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Attendance History</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-4">Date</th>
                    <th className="py-2 pr-4">Patient</th>
                    <th className="py-2 pr-4">Scheduled</th>
                    <th className="py-2 pr-4">Recorded</th>
                    <th className="py-2 pr-4">Method</th>
                    <th className="py-2">Flag</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {completedShifts.map((b) => (
                    <tr key={b.id}>
                      <td className="py-2.5 pr-4 font-mono tabular-nums">{b.date}</td>
                      <td className="py-2.5 pr-4 font-medium">{b.patientName}</td>
                      <td className="py-2.5 pr-4 font-mono tabular-nums">{b.durationHours}h</td>
                      <td className="py-2.5 pr-4 font-mono tabular-nums">
                        {b.actualMinutes ? `${b.actualMinutes} mins` : '—'}
                      </td>
                      <td className="py-2.5 pr-4">{b.clockInMethod || 'Manual'}</td>
                      <td className="py-2.5">
                        {b.lateFlag ? (
                          <span className="text-amber-700 font-medium">Late Arrival</span>
                        ) : (
                          <span className="text-emerald-700 font-medium">On Time</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: DAILY CARE REPORTS */}
      {tab === 'care-reports' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-[#0F766E]" />
              <h3 className="text-base font-semibold text-slate-900">Submit Daily Care Report</h3>
            </div>
            <p className="text-xs text-slate-600">
              Record factual visit observations, intake, tasks, and optional vitals measurements.
            </p>
            <form onSubmit={handleSubmitCareReport} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Select Shift</label>
                <select
                  required
                  value={reportBookingId}
                  onChange={(e) => setReportBookingId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Choose shift...</option>
                  {bookings
                    .filter((b) => ['Accepted', 'InProgress', 'Completed'].includes(b.status))
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.date} — {b.patientName} ({b.status})
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">General Condition</label>
                <input
                  required
                  value={repCondition}
                  onChange={(e) => setRepCondition(e.target.value)}
                  placeholder="Alert, comfortable, good appetite"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Activities & Mobility</label>
                <input
                  required
                  value={repActivities}
                  onChange={(e) => setRepActivities(e.target.value)}
                  placeholder="15-minute indoor walk with walker, seated stretches"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Food & Fluid Intake</label>
                <input
                  required
                  value={repIntake}
                  onChange={(e) => setRepIntake(e.target.value)}
                  placeholder="Ate full lunch, 900ml water during shift"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Tasks Completed (comma-sep)
                  </label>
                  <input
                    value={repTasks}
                    onChange={(e) => setRepTasks(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Medications Given (comma-sep)
                  </label>
                  <input
                    value={repMeds}
                    onChange={(e) => setRepMeds(e.target.value)}
                    placeholder="Metformin 500mg"
                    className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-4 gap-2">
                <div>
                  <label className="block text-slate-600 mb-1">BP (mmHg)</label>
                  <input
                    value={repBP}
                    onChange={(e) => setRepBP(e.target.value)}
                    placeholder="122/78"
                    className="w-full px-2 py-1.5 font-mono border border-slate-200 rounded"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Glucose</label>
                  <input
                    value={repGlucose}
                    onChange={(e) => setRepGlucose(e.target.value)}
                    placeholder="6.4 mmol/L"
                    className="w-full px-2 py-1.5 font-mono border border-slate-200 rounded"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Temp</label>
                  <input
                    value={repTemp}
                    onChange={(e) => setRepTemp(e.target.value)}
                    placeholder="98.4 °F"
                    className="w-full px-2 py-1.5 font-mono border border-slate-200 rounded"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Weight</label>
                  <input
                    value={repWeight}
                    onChange={(e) => setRepWeight(e.target.value)}
                    placeholder="64 kg"
                    className="w-full px-2 py-1.5 font-mono border border-slate-200 rounded"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Observations Note</label>
                <textarea
                  rows={2}
                  value={repNotes}
                  onChange={(e) => setRepNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={repBusy}
                className="px-4 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white font-medium rounded-lg"
              >
                {repBusy ? 'Submitting...' : 'Submit Care Report'}
              </button>
            </form>
          </div>

          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">
              Submitted Reports ({careReports.length})
            </h3>
            {careReports.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">No care reports submitted yet.</p>
            ) : (
              <div className="space-y-3">
                {careReports.map((r) => (
                  <div key={r.id} className="border border-slate-200 rounded-lg p-3.5 text-xs space-y-1">
                    <div className="flex justify-between font-semibold text-slate-900">
                      <span>{r.patientName}</span>
                      <span className="font-mono text-slate-500">{r.reportDate}</span>
                    </div>
                    <div className="text-slate-700">{r.generalCondition}</div>
                    <div className="text-slate-500">
                      BP: {r.bloodPressure || '—'} · Glucose: {r.bloodGlucose || '—'} · Temp:{' '}
                      {r.temperature || '—'}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: MESSAGES */}
      {tab === 'messages' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-4 space-y-2">
            <h3 className="text-sm font-semibold text-slate-900 pb-2 border-b border-slate-100">
              Family Conversations
            </h3>
            {bookings.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => b.id && setActiveChatBookingId(b.id)}
                className={`w-full text-left p-3 rounded-lg border text-xs ${
                  selectedChatBooking?.id === b.id
                    ? 'border-[#0F766E] bg-[#0F766E]/5'
                    : 'border-slate-100 hover:bg-slate-50'
                }`}
              >
                <div className="font-semibold text-slate-900">{b.patientName}</div>
                <div className="text-slate-500 font-mono">{b.date}</div>
              </button>
            ))}
          </div>
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 flex flex-col min-h-[380px]">
            {!selectedChatBooking ? (
              <div className="flex-1 flex items-center justify-center text-sm text-slate-500">
                No active bookings to message yet.
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
                  <div className="text-sm font-semibold text-slate-900">
                    Shift with {selectedChatBooking.patientName} ({selectedChatBooking.date})
                  </div>
                  <MessageSquare className="w-4 h-4 text-[#0F766E]" />
                </div>
                <div className="flex-1 space-y-3 overflow-y-auto max-h-72">
                  {chatMessages.map((m) => {
                    const mine = m.senderId === firebaseUser?.uid;
                    return (
                      <div
                        key={m.id}
                        className={`p-3 rounded-lg max-w-[80%] text-xs ${
                          mine ? 'ml-auto bg-[#0F766E] text-white' : 'bg-slate-100 text-slate-900'
                        }`}
                      >
                        <div className="font-semibold">{m.senderName}</div>
                        <p className="mt-0.5">{m.body}</p>
                      </div>
                    );
                  })}
                </div>
                <form onSubmit={handleSendNurseMessage} className="pt-3 mt-3 border-t border-slate-100 flex gap-2">
                  <input
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Reply to family..."
                    className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg"
                  >
                    Send
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: EARNINGS */}
      {tab === 'earnings' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Completed Shift Earnings', val: `$${earningsStats.gross.toFixed(2)}` },
              { label: 'Paid to Date', val: `$${earningsStats.paid.toFixed(2)}` },
              { label: 'Pending Settlement', val: `$${earningsStats.pending.toFixed(2)}` },
              { label: 'Recorded Hours', val: `${earningsStats.totalHours}h` },
            ].map((k) => (
              <div key={k.label} className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="text-xs text-slate-500">{k.label}</div>
                <div className="text-2xl font-mono tabular-nums font-semibold text-slate-900 mt-1">
                  {k.val}
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-[#0F766E]" />
              <h3 className="text-base font-semibold text-slate-900">Shift Earnings Ledger</h3>
            </div>
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-4">Date</th>
                  <th className="py-2 pr-4">Patient</th>
                  <th className="py-2 pr-4 text-right">Hours</th>
                  <th className="py-2 pr-4 text-right">Nurse Payout</th>
                  <th className="py-2">Payment Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {completedShifts.map((b) => (
                  <tr key={b.id}>
                    <td className="py-2.5 pr-4 font-mono tabular-nums">{b.date}</td>
                    <td className="py-2.5 pr-4 font-medium">{b.patientName}</td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                      {b.durationHours}h
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums font-semibold">
                      ${(b.hourlyRate * b.durationHours).toFixed(2)}
                    </td>
                    <td className="py-2.5">{b.paymentStatus}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 6: CREDENTIALS & PROFILE */}
      {tab === 'profile' && (
        <form onSubmit={handleSaveNurseProfile} className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-xs">
            <h3 className="text-base font-semibold text-slate-900">
              Public Professional Profile (Visible in Family Discovery once Verified)
            </h3>
            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Full Display Name</label>
                <input
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Nadia Karim, RN"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Service Area</label>
                <select
                  value={serviceArea}
                  onChange={(e) => setServiceArea(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {serviceAreas.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">City</label>
                <input
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Short Introduction & Care Approach</label>
              <textarea
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Describe your elder care background, bedside manner, and clinical training..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1.5">Specialities</label>
              <div className="flex flex-wrap gap-2">
                {availableSpecialities.map((sp) => {
                  const active = selectedSpecs.includes(sp);
                  return (
                    <button
                      key={sp}
                      type="button"
                      onClick={() =>
                        setSelectedSpecs((prev) =>
                          active ? prev.filter((x) => x !== sp) : [...prev, sp].slice(0, 10)
                        )
                      }
                      className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                        active
                          ? 'border-[#0F766E] bg-[#0F766E]/10 text-[#0F766E]'
                          : 'border-slate-200 text-slate-600'
                      }`}
                    >
                      {sp}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid sm:grid-cols-4 gap-4">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Experience (Years)</label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={experienceYears}
                  onChange={(e) => setExperienceYears(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Hourly Charge ($)</label>
                <input
                  type="number"
                  min={5}
                  max={500}
                  value={hourlyRate}
                  onChange={(e) => setHourlyRate(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Min Hours / Shift</label>
                <input
                  type="number"
                  min={1}
                  max={24}
                  value={minHours}
                  onChange={(e) => setMinHours(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Languages</label>
                <input
                  value={languages}
                  onChange={(e) => setLanguages(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-4 items-end">
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1.5">Preferred Working Days</label>
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAYS.map((day) => {
                    const active = preferredDays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() =>
                          setPreferredDays((prev) =>
                            active ? prev.filter((d) => d !== day) : [...prev, day]
                          )
                        }
                        className={`px-3 py-1.5 rounded-lg border text-xs font-medium ${
                          active
                            ? 'border-[#0F766E] bg-[#0F766E] text-white'
                            : 'border-slate-200 text-slate-600'
                        }`}
                      >
                        {day}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Start Hour</label>
                  <input
                    type="time"
                    value={workStart}
                    onChange={(e) => setWorkStart(e.target.value)}
                    className="w-full px-2 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">End Hour</label>
                  <input
                    type="time"
                    value={workEnd}
                    onChange={(e) => setWorkEnd(e.target.value)}
                    className="w-full px-2 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Certifications Summary (comma-separated)
                </label>
                <input
                  value={certSummary}
                  onChange={(e) => setCertSummary(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Additional Fee Policy (Optional)
                </label>
                <input
                  value={additionalFeeNote}
                  onChange={(e) => setAdditionalFeeNote(e.target.value)}
                  placeholder="e.g. Night shift +$4/hr"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
            </div>
          </div>

          {/* Private PII & Document Upload Section */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-xs">
            <h3 className="text-base font-semibold text-slate-900">
              Private Verification & Credential Documents (Visible only to You & Administrators)
            </h3>
            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Phone Number</label>
                <input
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Nursing License / Reg No.</label>
                <input
                  required
                  value={licenseNo}
                  onChange={(e) => setLicenseNo(e.target.value)}
                  placeholder="e.g. BNMC-RN-48219"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Date of Birth</label>
                <input
                  type="date"
                  value={dob}
                  onChange={(e) => setDob(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div className="grid sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Residential Address</label>
                <input
                  value={resAddress}
                  onChange={(e) => setResAddress(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Education & Training</label>
                <input
                  value={education}
                  onChange={(e) => setEducation(e.target.value)}
                  placeholder="B.Sc. in Nursing"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Gender (Optional)</label>
                <input
                  value={gender}
                  onChange={(e) => setGender(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Emergency Contact Name</label>
                <input
                  value={emName}
                  onChange={(e) => setEmName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Emergency Contact Phone</label>
                <input
                  value={emPhone}
                  onChange={(e) => setEmPhone(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="border-t border-slate-100 pt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">
                  Uploaded License & ID Documents ({docsList.length}/6)
                </span>
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer font-medium">
                    <Upload className="w-3.5 h-3.5" />
                    Upload Nursing License
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      className="hidden"
                      onChange={(e) => handleDocUpload(e, 'Nursing License')}
                    />
                  </label>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer font-medium">
                    <Upload className="w-3.5 h-3.5" />
                    Upload National ID
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      className="hidden"
                      onChange={(e) => handleDocUpload(e, 'National Identity Document')}
                    />
                  </label>
                </div>
              </div>
              {docsList.length === 0 ? (
                <p className="text-slate-500">
                  No documents attached yet. Attach license and ID images for administrator verification.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {docsList.map((d, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between p-2.5 bg-slate-50 border border-slate-200 rounded-lg"
                    >
                      <div className="flex items-center gap-2">
                        <FileText className="w-3.5 h-3.5 text-[#0F766E]" />
                        <span>
                          <strong>{d.category}:</strong> {d.name} ({d.reference})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDocsList((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-red-700 hover:underline"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={profileBusy}
                className="px-5 py-2.5 bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-medium rounded-lg"
              >
                {profileBusy ? 'Saving...' : 'Save Profile & Submit for Verification'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* PATIENT CARE SUMMARY MODAL */}
      {inspectPatient && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full max-h-[85vh] overflow-y-auto p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-serif text-xl font-semibold text-slate-900">
                {inspectPatient.fullName} — Care Summary
              </h3>
              <button type="button" onClick={() => setInspectPatient(null)}>
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div>
              <strong>Address:</strong> {inspectPatient.address}, {inspectPatient.area}
            </div>
            <div>
              <strong>Emergency Contact:</strong> {inspectPatient.emergencyContactName} (
              {inspectPatient.emergencyContactPhone})
            </div>
            <div>
              <strong>Doctor:</strong> {inspectPatient.doctorName || 'N/A'} (
              {inspectPatient.doctorPhone || 'N/A'})
            </div>
            <div className="text-red-700 font-medium">
              <strong>Allergies:</strong> {inspectPatient.allergies.join(', ') || 'None'}
            </div>
            <div>
              <strong>Medical History:</strong> {inspectPatient.medicalHistory || 'None recorded'}
            </div>
            <div>
              <strong>Medications:</strong>
              <ul className="list-disc pl-4 mt-1 space-y-1">
                {inspectPatient.medications.map((m, i) => (
                  <li key={i}>
                    {m.name} ({m.dosage}) at {m.scheduleTime}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <strong>General Care Notes:</strong> {inspectPatient.generalNotes || 'None'}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
