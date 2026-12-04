import React, { useMemo, useState } from 'react';
import {
  Search,
  Star,
  CheckCircle2,
  SlidersHorizontal,
  Scale,
  X,
  Calendar,
  Clock,
  ShieldAlert,
  Sparkles,
  Flag,
  MapPin,
  Languages,
  ArrowRight,
  Stethoscope,
} from 'lucide-react';
import {
  collection,
  doc,
  serverTimestamp,
  writeBatch,
  updateDoc,
  arrayUnion,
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
import {
  HERO_IMAGE_PATH,
  COMPANION_IMAGE_PATH,
  DEFAULT_PLATFORM_SETTINGS,
} from '../lib/seedData';
import {
  NursePublicProfile,
  PatientProfile,
  Booking,
  NurseReview,
  PlatformSetting,
  PackageType,
  BLUEPRINT_LIMITS,
} from '../types/carenest';

interface PublicDiscoveryProps {
  nurses: NursePublicProfile[];
  reviews: NurseReview[];
  patients: PatientProfile[];
  bookings: Booking[];
  platformSettings: PlatformSetting;
  nursesLoading: boolean;
  onNavigateToFamilyPatients: () => void;
  onBookingCreated: () => void;
}

interface AiRecommendation {
  nurseId: string;
  matchFitLabel: string;
  explanation: string;
  reviewPrompt: string;
}

export function PublicDiscovery({
  nurses,
  reviews,
  patients,
  bookings,
  platformSettings,
  nursesLoading,
  onNavigateToFamilyPatients,
  onBookingCreated,
}: PublicDiscoveryProps) {
  const { firebaseUser, userAccount, openAuthModal, setActiveWorkspace } = useAuth();

  // Search & filters
  const [searchQuery, setSearchQuery] = useState('');
  const [areaFilter, setAreaFilter] = useState('All');
  const [specialityFilter, setSpecialityFilter] = useState('All');
  const [minExperience, setMinExperience] = useState(0);
  const [maxRate, setMaxRate] = useState(200);
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [sortBy, setSortBy] = useState<'relevance' | 'price_asc' | 'price_desc' | 'rating' | 'experience'>('relevance');

  // Comparison
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareModalOpen, setCompareModalOpen] = useState(false);

  // Profile & Booking modals
  const [selectedNurse, setSelectedNurse] = useState<NursePublicProfile | null>(null);
  const [bookingNurse, setBookingNurse] = useState<NursePublicProfile | null>(null);
  const [bookingPatientId, setBookingPatientId] = useState('');
  const [bookingDate, setBookingDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().split('T')[0];
  });
  const [bookingStart, setBookingStart] = useState('09:00');
  const [bookingEnd, setBookingEnd] = useState('13:00');
  const [packageType, setPackageType] = useState<PackageType>('Single');
  const [bookingNotes, setBookingNotes] = useState('');
  const [bookingBusy, setBookingBusy] = useState(false);
  const [bookingFeedback, setBookingFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  // AI Matching
  const [aiPatientId, setAiPatientId] = useState('');
  const [aiCustomArea, setAiCustomArea] = useState('');
  const [aiCustomLanguage, setAiCustomLanguage] = useState('English');
  const [aiCustomNeeds, setAiCustomNeeds] = useState('Mobility Assistance, Medication Reminders');
  const [aiCustomBudget, setAiCustomBudget] = useState(45);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiResult, setAiResult] = useState<{ summary: string; recommendations: AiRecommendation[] } | null>(null);

  const serviceAreas = platformSettings.serviceAreas?.length
    ? platformSettings.serviceAreas
    : DEFAULT_PLATFORM_SETTINGS.serviceAreas;
  const specialities = platformSettings.specialities?.length
    ? platformSettings.specialities
    : DEFAULT_PLATFORM_SETTINGS.specialities;
  const serviceFeePercent = platformSettings.serviceFeePercent ?? 8;

  // Compute live review stats per nurse
  const nurseReviewMap = useMemo(() => {
    const map = new Map<string, NurseReview[]>();
    for (const r of reviews) {
      if (r.moderationStatus !== 'Published') continue;
      const list = map.get(r.nurseId) || [];
      list.push(r);
      map.set(r.nurseId, list);
    }
    return map;
  }, [reviews]);

  const enrichedNurses = useMemo(() => {
    return nurses
      .filter((n) => n.verificationStatus === 'Verified' && n.accountStatus === 'Active')
      .map((n) => {
        const nurseReviews = nurseReviewMap.get(n.id || '') || [];
        if (nurseReviews.length > 0) {
          const sum = nurseReviews.reduce((acc, r) => acc + r.overallRating, 0);
          return {
            ...n,
            ratingAvg: Number((sum / nurseReviews.length).toFixed(1)),
            reviewCount: nurseReviews.length,
          };
        }
        return n;
      });
  }, [nurses, nurseReviewMap]);

  const filteredNurses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = enrichedNurses.filter((n) => {
      if (areaFilter !== 'All' && n.serviceArea !== areaFilter) return false;
      if (specialityFilter !== 'All' && !n.specialities.includes(specialityFilter)) return false;
      if (n.experienceYears < minExperience) return false;
      if (n.hourlyRate > maxRate) return false;
      if (onlyAvailable && !n.available) return false;
      if (q) {
        const hay = `${n.displayName} ${n.city} ${n.serviceArea} ${n.specialities.join(' ')} ${n.languages.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'price_asc') return a.hourlyRate - b.hourlyRate;
      if (sortBy === 'price_desc') return b.hourlyRate - a.hourlyRate;
      if (sortBy === 'rating') return b.ratingAvg - a.ratingAvg;
      if (sortBy === 'experience') return b.experienceYears - a.experienceYears;
      return b.completedShiftsCount - a.completedShiftsCount;
    });
  }, [enrichedNurses, areaFilter, specialityFilter, minExperience, maxRate, onlyAvailable, searchQuery, sortBy]);

  const comparedNurses = useMemo(
    () => enrichedNurses.filter((n) => n.id && compareIds.includes(n.id)),
    [enrichedNurses, compareIds]
  );

  const toggleCompare = (nurseId?: string) => {
    if (!nurseId) return;
    setCompareIds((prev) => {
      if (prev.includes(nurseId)) return prev.filter((id) => id !== nurseId);
      if (prev.length >= 3) return [...prev.slice(1), nurseId];
      return [...prev, nurseId];
    });
  };

  const openBookingForNurse = (nurse: NursePublicProfile) => {
    if (!firebaseUser) {
      openAuthModal('family');
      return;
    }
    setBookingNurse(nurse);
    setBookingFeedback(null);
    if (patients.length > 0 && !bookingPatientId) {
      setBookingPatientId(patients[0].id || '');
    }
  };

  // Calculate booking duration and pricing
  const durationHours = useMemo(() => {
    const [sh, sm] = bookingStart.split(':').map(Number);
    const [eh, em] = bookingEnd.split(':').map(Number);
    if (Number.isNaN(sh) || Number.isNaN(eh)) return 0;
    const mins = eh * 60 + em - (sh * 60 + sm);
    return mins > 0 ? Number((mins / 60).toFixed(2)) : 0;
  }, [bookingStart, bookingEnd]);

  const costBreakdown = useMemo(() => {
    if (!bookingNurse || durationHours <= 0) {
      return { base: 0, serviceFee: 0, discount: 0, total: 0 };
    }
    const base = Number((bookingNurse.hourlyRate * durationHours).toFixed(2));
    const serviceFee = Number(((base * serviceFeePercent) / 100).toFixed(2));
    const discountRate = packageType === 'Monthly' ? 0.12 : packageType === 'Weekly' ? 0.05 : 0;
    const discount = Number((base * discountRate).toFixed(2));
    const total = Number(Math.max(0, base + serviceFee - discount).toFixed(2));
    return { base, serviceFee, discount, total };
  }, [bookingNurse, durationHours, serviceFeePercent, packageType]);

  const hasOverlap = useMemo(() => {
    if (!bookingNurse || !bookingDate || durationHours <= 0) return false;
    return bookings.some(
      (b) =>
        b.nurseId === bookingNurse.id &&
        b.date === bookingDate &&
        ['Pending', 'Accepted', 'InProgress'].includes(b.status) &&
        b.startTime < bookingEnd &&
        bookingStart < b.endTime
    );
  }, [bookings, bookingNurse, bookingDate, bookingStart, bookingEnd, durationHours]);

  const handleSubmitBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !bookingNurse?.id) return;
    if (!firebaseUser.emailVerified) {
      setBookingFeedback({
        type: 'error',
        text: 'Please verify your email address before submitting a booking request.',
      });
      return;
    }
    const patient = patients.find((p) => p.id === bookingPatientId);
    if (!patient || !patient.id) {
      setBookingFeedback({
        type: 'error',
        text: 'Select a patient profile first. You can create one in the Family Portal.',
      });
      return;
    }
    if (durationHours < bookingNurse.minHours) {
      setBookingFeedback({
        type: 'error',
        text: `This nurse requires a minimum shift duration of ${bookingNurse.minHours} hours.`,
      });
      return;
    }
    if (hasOverlap) {
      setBookingFeedback({
        type: 'error',
        text: 'Selected shift overlaps with an existing booking for this nurse. Choose a different time slot.',
      });
      return;
    }

    setBookingBusy(true);
    setBookingFeedback(null);
    try {
      const batch = writeBatch(db);
      const newBookingRef = doc(collection(db, 'bookings'));
      batch.set(newBookingRef, {
        patientId: patient.id,
        patientName: clampStr(patient.fullName, 100),
        familyOwnerId: patient.ownerId,
        nurseId: bookingNurse.id,
        nurseOwnerId: bookingNurse.ownerId,
        nurseName: clampStr(bookingNurse.displayName, 100),
        date: bookingDate,
        startTime: bookingStart,
        endTime: bookingEnd,
        durationHours,
        packageType,
        hourlyRate: bookingNurse.hourlyRate,
        serviceFee: costBreakdown.serviceFee,
        discountAmount: costBreakdown.discount,
        totalCost: costBreakdown.total,
        status: 'Pending',
        paymentStatus: 'Pending',
        notes: clampStr(bookingNotes, BLUEPRINT_LIMITS.notesMax),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // Authorize nurse to read assigned patient summary if under limit
      const currentAssigned = patient.assignedNurseIds || [];
      if (!currentAssigned.includes(bookingNurse.ownerId) && currentAssigned.length < 10) {
        batch.update(doc(db, 'patients', patient.id), {
          assignedNurseIds: arrayUnion(bookingNurse.ownerId),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();

      await createInAppNotification({
        recipientId: bookingNurse.ownerId,
        title: 'New Booking Request',
        message: `${patient.fullName} requested a ${durationHours}h shift on ${bookingDate} (${bookingStart}–${bookingEnd}).`,
        category: 'booking',
      });

      await recordAuditLog({
        actorRole: userAccount?.role || 'family',
        action: 'CREATE_BOOKING_REQUEST',
        targetType: 'bookings',
        targetId: newBookingRef.id,
        details: `Requested ${bookingNurse.displayName} for ${patient.fullName} on ${bookingDate}.`,
      });

      setBookingFeedback({
        type: 'success',
        text: 'Booking request sent. View status, complete payment, and message your nurse in the Family Portal.',
      });
      setTimeout(() => {
        setBookingNurse(null);
        onBookingCreated();
      }, 900);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'bookings');
    } finally {
      setBookingBusy(false);
    }
  };

  const handleRunAiMatching = async () => {
    if (enrichedNurses.length === 0) {
      setAiError('No verified nurses are available in the directory to match.');
      return;
    }
    setAiBusy(true);
    setAiError('');
    setAiResult(null);

    const chosenPatient = patients.find((p) => p.id === aiPatientId);
    const patientPayload = chosenPatient
      ? {
          fullName: chosenPatient.fullName,
          age: chosenPatient.age,
          area: chosenPatient.area,
          city: chosenPatient.city,
          preferredLanguage: chosenPatient.preferredLanguage,
          conditions: chosenPatient.conditions,
          carePreferences: chosenPatient.carePreferences,
          maxHourlyBudget: aiCustomBudget,
        }
      : {
          fullName: 'Family Member',
          age: 76,
          area: aiCustomArea || serviceAreas[0],
          city: 'Dhaka',
          preferredLanguage: aiCustomLanguage,
          conditions: aiCustomNeeds.split(',').map((s) => s.trim()).filter(Boolean),
          maxHourlyBudget: aiCustomBudget,
        };

    try {
      const res = await fetch('/api/ai/recommend-nurses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patient: patientPayload,
          nurses: enrichedNurses.map((n) => ({
            id: n.id,
            displayName: n.displayName,
            city: n.city,
            serviceArea: n.serviceArea,
            specialities: n.specialities,
            languages: n.languages,
            experienceYears: n.experienceYears,
            hourlyRate: n.hourlyRate,
            available: n.available,
            preferredDays: n.preferredDays,
            ratingAvg: n.ratingAvg,
            completedShiftsCount: n.completedShiftsCount,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiError(data.error || 'Could not compute AI recommendations.');
      } else {
        setAiResult(data);
      }
    } catch {
      setAiError('Unable to reach recommendation service. Check server connection.');
    } finally {
      setAiBusy(false);
    }
  };

  const handleFlagReview = async (review: NurseReview) => {
    if (!review.id || !firebaseUser?.emailVerified) return;
    try {
      await updateDoc(doc(db, 'reviews', review.id), {
        moderationStatus: 'Flagged',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `reviews/${review.id}`);
    }
  };

  return (
    <div className="space-y-16 pb-20">
      {/* Platform Announcement Banner (only if set) */}
      {platformSettings.announcement && (
        <div className="bg-white border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-6 py-2.5 flex items-center justify-between gap-4 text-xs text-slate-600">
            <span>{platformSettings.announcement}</span>
            <span className="text-slate-500 whitespace-nowrap shrink-0">
              CareNest Coordination Notice
            </span>
          </div>
        </div>
      )}

      {/* Hero Section: 2-Column Balanced Split */}
      <section className="max-w-7xl mx-auto px-6 pt-8">
        <div className="grid lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between bg-white border border-slate-200 rounded-xl p-8 lg:p-10 space-y-6">
            <div className="space-y-4">
              <div className="text-xs font-medium text-[#0F766E] tracking-wide">
                Verified In-Home Elder Nursing Coordination
              </div>
              <h1 className="font-serif text-[clamp(2.25rem,3.6vw,3.35rem)] leading-[1.1] font-semibold text-slate-900 tracking-tight">
                Dependable in-home nursing care for the older adults you love.
              </h1>
              <p className="text-[15px] leading-relaxed text-slate-600 max-w-xl">
                Discover license-verified nurses by neighbourhood, speciality, and schedule.
                Coordinate shifts, verify clock-in attendance, review daily care reports, and keep
                authorized family members aligned in one place.
              </p>
            </div>

            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <a
                  href="#discover-nurses"
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Browse Verified Nurses
                  <ArrowRight className="w-4 h-4" />
                </a>
                {!firebaseUser ? (
                  <button
                    type="button"
                    onClick={() => openAuthModal('nurse')}
                    className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-900 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    Join as a Nurse
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      setActiveWorkspace(userAccount?.role === 'nurse' ? 'nurse' : 'family')
                    }
                    className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-900 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    Open My Workspace
                  </button>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-start gap-2 text-xs text-slate-500">
                <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>
                  Scope notice: CareNest supports care coordination and daily nursing logs. It does
                  not replace emergency services, a doctor&apos;s diagnosis, or clinical judgment.
                </span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 relative rounded-xl overflow-hidden border border-slate-200 bg-slate-100 min-h-[340px]">
            <img
              src={HERO_IMAGE_PATH}
              alt="Registered nurse reviewing an in-home care plan with an older woman"
              referrerPolicy="no-referrer"
              className="w-full h-full lg:h-full object-cover"
            />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/80 via-slate-950/35 to-transparent p-6 text-white">
              <p className="text-sm font-medium">
                Calm, structured daily continuity at home
              </p>
              <p className="text-xs text-slate-200 mt-1">
                Verified credentials · Linked family-nurse calendars · Timestamped shift logs
              </p>
            </div>
          </div>
        </div>

        {/* Full-Width 4-Column Capability Strip Below Hero */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
          {[
            {
              title: '01. Credential Verification',
              detail: 'Administrators review nursing registration and identity documents before listing.',
            },
            {
              title: '02. Linked Care Calendars',
              detail: 'Patient and nurse schedules stay synced with automatic overlap protection.',
            },
            {
              title: '03. Clock-In & Daily Logs',
              detail: 'Shift timestamps, vitals observations, and medication schedules shared clearly.',
            },
            {
              title: '04. Family Access Control',
              detail: 'Invite relatives as Care Managers or View Only with tracked record access.',
            },
          ].map((item) => (
            <div key={item.title} className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="text-sm font-semibold text-slate-900">{item.title}</div>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* AI-Assisted Explainable Nurse Match Workbench */}
      <section className="max-w-7xl mx-auto px-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 lg:p-8 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F766E]">
                <Sparkles className="w-3.5 h-3.5" />
                Explainable Matching Assistant
              </div>
              <h2 className="font-serif text-2xl font-semibold text-slate-900 mt-1">
                Match a verified nurse to your parent&apos;s routine
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Ranks available verified nurses by speciality, language, area, and hourly budget
                with transparent reasoning for you to review.
              </p>
            </div>
            <button
              type="button"
              onClick={handleRunAiMatching}
              disabled={aiBusy || enrichedNurses.length === 0}
              className="px-4 py-2.5 bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {aiBusy ? 'Analyzing Fit...' : 'Get Explainable Matches'}
            </button>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
            {patients.length > 0 ? (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Patient Profile
                </label>
                <select
                  value={aiPatientId}
                  onChange={(e) => setAiPatientId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Custom criteria below</option>
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.fullName} ({p.area})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Service Area
                </label>
                <select
                  value={aiCustomArea}
                  onChange={(e) => setAiCustomArea(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Any Dhaka Area</option>
                  {serviceAreas.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Preferred Language
              </label>
              <input
                type="text"
                value={aiCustomLanguage}
                onChange={(e) => setAiCustomLanguage(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                placeholder="English, Bengali..."
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Care Needs Focus
              </label>
              <input
                type="text"
                value={aiCustomNeeds}
                onChange={(e) => setAiCustomNeeds(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                placeholder="Dementia care, mobility..."
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Max Hourly Budget ($/hr)
              </label>
              <input
                type="number"
                min={10}
                max={300}
                value={aiCustomBudget}
                onChange={(e) => setAiCustomBudget(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          {aiError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
              {aiError}
            </div>
          )}

          {aiResult && (
            <div className="border-t border-slate-200 pt-5 space-y-4">
              <p className="text-sm text-slate-700">{aiResult.summary}</p>
              <div className="grid md:grid-cols-3 gap-4">
                {aiResult.recommendations.map((rec) => {
                  const matchedNurse = enrichedNurses.find((n) => n.id === rec.nurseId);
                  if (!matchedNurse) return null;
                  return (
                    <div
                      key={rec.nurseId}
                      className="border border-slate-200 rounded-lg p-4 space-y-3 bg-slate-50/50"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-medium text-[#0F766E]">
                            {rec.matchFitLabel}
                          </div>
                          <div className="text-sm font-semibold text-slate-900">
                            {matchedNurse.displayName}
                          </div>
                        </div>
                        <span className="text-sm font-mono tabular-nums font-semibold text-slate-900">
                          ${matchedNurse.hourlyRate}/hr
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">{rec.explanation}</p>
                      <div className="text-xs text-slate-700 pt-2 border-t border-slate-200">
                        <span className="font-medium">Confirm before booking:</span>{' '}
                        {rec.reviewPrompt}
                      </div>
                      <button
                        type="button"
                        onClick={() => openBookingForNurse(matchedNurse)}
                        className="w-full px-3 py-2 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        Request Booking
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Nurse Discovery, Search, Filter & Compare */}
      <section id="discover-nurses" className="max-w-7xl mx-auto px-6 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-serif text-3xl font-semibold text-slate-900 tracking-tight">
              Verified Nurses Directory
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Filter by service area, clinical speciality, experience, and hourly rate. Select up to
              3 nurses to compare side by side.
            </p>
          </div>

          {compareIds.length > 0 && (
            <button
              type="button"
              onClick={() => setCompareModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white text-xs font-medium rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Scale className="w-3.5 h-3.5" />
              Compare Selected ({compareIds.length})
            </button>
          )}
        </div>

        {/* Filter Bar */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Search Name, Area, or Skill
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="e.g. Uttara, Dementia, Bengali..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Service Area</label>
            <select
              value={areaFilter}
              onChange={(e) => setAreaFilter(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="All">All Areas</option>
              {serviceAreas.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Speciality</label>
            <select
              value={specialityFilter}
              onChange={(e) => setSpecialityFilter(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="All">All Specialities</option>
              {specialities.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Sort By</label>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="relevance">Relevance</option>
              <option value="rating">Highest Rating</option>
              <option value="price_asc">Hourly Rate: Low to High</option>
              <option value="price_desc">Hourly Rate: High to Low</option>
              <option value="experience">Most Experience</option>
            </select>
          </div>

          <div className="flex items-center justify-between gap-2 pb-1">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyAvailable}
                onChange={(e) => setOnlyAvailable(e.target.checked)}
                className="rounded border-slate-300 text-[#0F766E]"
              />
              Available now
            </label>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setAreaFilter('All');
                setSpecialityFilter('All');
                setMinExperience(0);
                setMaxRate(200);
                setOnlyAvailable(false);
              }}
              className="text-xs text-slate-500 hover:text-slate-900"
            >
              Reset
            </button>
          </div>

          <div className="sm:col-span-2 lg:col-span-6 flex flex-wrap items-center gap-6 pt-2 border-t border-slate-100 text-xs text-slate-600">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
              <span>Min experience:</span>
              {[0, 3, 5, 10].map((yr) => (
                <button
                  key={yr}
                  type="button"
                  onClick={() => setMinExperience(yr)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                    minExperience === yr
                      ? 'bg-[#0F766E] text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {yr === 0 ? 'Any' : `${yr}+ yrs`}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <span>Max hourly rate:</span>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                ${maxRate}/hr
              </span>
              <input
                type="range"
                min={20}
                max={120}
                step={5}
                value={maxRate}
                onChange={(e) => setMaxRate(Number(e.target.value))}
                className="accent-[#0F766E]"
              />
            </div>
          </div>
        </div>

        {/* Nurse Directory Grid */}
        {nursesLoading ? (
          <div className="grid md:grid-cols-2 gap-6">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="bg-white border border-slate-200 rounded-xl p-6 h-56 animate-pulse"
              />
            ))}
          </div>
        ) : filteredNurses.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
            <Stethoscope className="w-8 h-8 text-slate-400 mx-auto" />
            <h3 className="text-base font-semibold text-slate-900">
              No verified nurses match your current filters
            </h3>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              {enrichedNurses.length === 0
                ? 'The nurse directory is waiting for verified profiles. Sign in as an Administrator to publish the starter directory, or apply as a Nurse.'
                : 'Try broadening your service area, hourly rate ceiling, or speciality filter.'}
            </p>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-6">
            {filteredNurses.map((nurse) => {
              const isCompared = nurse.id ? compareIds.includes(nurse.id) : false;
              const initials = nurse.displayName
                .split(' ')
                .slice(0, 2)
                .map((s) => s[0])
                .join('');

              return (
                <article
                  key={nurse.id}
                  className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-5"
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-center gap-4">
                        <div className="w-16 h-16 rounded-xl overflow-hidden bg-slate-100 border border-slate-200 shrink-0 flex items-center justify-center text-lg font-serif font-semibold text-slate-700">
                          {nurse.photoUrl ? (
                            <img
                              src={nurse.photoUrl}
                              alt={nurse.displayName}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span>{initials}</span>
                          )}
                        </div>
                        <div>
                          <h3 className="text-lg font-semibold text-slate-900">
                            {nurse.displayName}
                          </h3>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5">
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Verified
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {nurse.experienceYears} yrs exp
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 text-slate-700 font-mono tabular-nums">
                              <Star className="w-3.5 h-3.5 text-amber-600 fill-amber-500" />
                              {nurse.ratingAvg.toFixed(1)} ({nurse.reviewCount})
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-xl font-mono tabular-nums font-semibold text-slate-900">
                          ${nurse.hourlyRate}
                          <span className="text-xs font-sans font-normal text-slate-500">/hr</span>
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                          Min {nurse.minHours}h shift
                        </div>
                      </div>
                    </div>

                    <p className="text-sm text-slate-600 leading-relaxed line-clamp-2">
                      {nurse.bio || 'Experienced geriatric home care nurse.'}
                    </p>

                    {/* Zero-pill clean metadata rows */}
                    <div className="space-y-1.5 text-xs text-slate-600 border-t border-slate-100 pt-3">
                      <div className="flex items-center gap-2">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>
                          {nurse.serviceArea}, {nurse.city}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className={nurse.available ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
                          {nurse.available ? 'Available for bookings' : 'Currently unavailable'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Languages className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{nurse.languages.join(' · ')}</span>
                      </div>
                      <div className="text-slate-700 font-medium pt-0.5">
                        {nurse.specialities.join(' · ')}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => toggleCompare(nurse.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                        isCompared
                          ? 'border-[#0F766E] bg-[#0F766E]/10 text-[#0F766E]'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {isCompared ? 'Selected to Compare' : 'Compare'}
                    </button>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedNurse(nurse)}
                        className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        View Profile
                      </button>
                      <button
                        type="button"
                        onClick={() => openBookingForNurse(nurse)}
                        className="px-4 py-2 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        Book Nurse
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Editorial Care Continuity Section */}
      <section className="max-w-7xl mx-auto px-6">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-5 min-h-[280px] bg-slate-100">
            <img
              src={COMPANION_IMAGE_PATH}
              alt="Adult daughter reviewing morning care notes with her father"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="lg:col-span-7 p-8 lg:p-10 flex flex-col justify-center space-y-4">
            <div className="text-xs font-medium text-[#0F766E]">
              Shared Family Continuity
            </div>
            <h2 className="font-serif text-2xl lg:text-3xl font-semibold text-slate-900">
              One clear record for siblings, doctors, and visiting nurses
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Manage multiple older family members from a single account. Document allergies,
              clinician-confirmed medication schedules, emergency contacts, and daily care notes,
              and invite trusted relatives with Owner, Care Manager, or View Only permissions.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => (firebaseUser ? onNavigateToFamilyPatients() : openAuthModal('family'))}
                className="px-4 py-2.5 text-sm font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {firebaseUser ? 'Manage Patient Profiles' : 'Create Family Account'}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Nurse Detail & Reviews Modal */}
      {selectedNurse && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-xl overflow-hidden bg-slate-100 border border-slate-200 shrink-0 flex items-center justify-center font-serif text-xl font-semibold text-slate-700">
                  {selectedNurse.photoUrl ? (
                    <img
                      src={selectedNurse.photoUrl}
                      alt={selectedNurse.displayName}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    selectedNurse.displayName.slice(0, 2)
                  )}
                </div>
                <div>
                  <h3 className="font-serif text-2xl font-semibold text-slate-900">
                    {selectedNurse.displayName}
                  </h3>
                  <div className="text-xs text-slate-600 mt-1">
                    {selectedNurse.verificationStatus} · {selectedNurse.experienceYears} years experience ·{' '}
                    {selectedNurse.completedShiftsCount} completed shifts
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedNurse(null)}
                className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4 text-sm text-slate-700">
              <p className="leading-relaxed">{selectedNurse.bio}</p>

              <div className="grid sm:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs">
                <div>
                  <div className="text-slate-500">Service Area & City</div>
                  <div className="font-medium text-slate-900 mt-0.5">
                    {selectedNurse.serviceArea}, {selectedNurse.city}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Hourly Charge & Minimum</div>
                  <div className="font-mono tabular-nums font-medium text-slate-900 mt-0.5">
                    ${selectedNurse.hourlyRate}/hr · Min {selectedNurse.minHours} hrs
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Preferred Working Days & Hours</div>
                  <div className="font-medium text-slate-900 mt-0.5">
                    {selectedNurse.preferredDays.join(', ')} · {selectedNurse.workingHoursStart}–
                    {selectedNurse.workingHoursEnd}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Languages Spoken</div>
                  <div className="font-medium text-slate-900 mt-0.5">
                    {selectedNurse.languages.join(', ')}
                  </div>
                </div>
              </div>

              {selectedNurse.additionalFeeNote && (
                <div className="text-xs text-slate-600">
                  <span className="font-medium text-slate-900">Fee terms:</span>{' '}
                  {selectedNurse.additionalFeeNote}
                </div>
              )}

              <div>
                <h4 className="text-xs font-semibold text-slate-900 mb-1.5">
                  Certifications & Qualifications
                </h4>
                <div className="text-xs text-slate-600">
                  {(selectedNurse.certificationsSummary || ['Registered Nursing License Verified']).join(
                    ' · '
                  )}
                </div>
              </div>

              <div className="border-t border-slate-200 pt-4 space-y-3">
                <h4 className="text-sm font-semibold text-slate-900">
                  Verified Family Reviews ({(nurseReviewMap.get(selectedNurse.id || '') || []).length})
                </h4>
                {(nurseReviewMap.get(selectedNurse.id || '') || []).length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No written reviews published yet for this nurse.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {(nurseReviewMap.get(selectedNurse.id || '') || []).map((rev) => (
                      <div key={rev.id} className="border border-slate-200 rounded-lg p-3 space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-900">{rev.reviewerName}</span>
                          <span className="font-mono tabular-nums text-slate-700">
                            {rev.overallRating.toFixed(1)} / 5.0
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                          Professionalism {rev.professionalism} · Punctuality {rev.punctuality} ·
                          Communication {rev.communication} · Care {rev.careQuality}
                        </div>
                        <p className="text-xs text-slate-700">{rev.comment}</p>
                        {firebaseUser?.uid === selectedNurse.ownerId && (
                          <button
                            type="button"
                            onClick={() => handleFlagReview(rev)}
                            className="inline-flex items-center gap-1 text-[11px] text-amber-700 hover:underline"
                          >
                            <Flag className="w-3 h-3" />
                            Flag for moderation
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setSelectedNurse(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = selectedNurse;
                  setSelectedNurse(null);
                  openBookingForNurse(target);
                }}
                className="px-4 py-2 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg"
              >
                Book This Nurse
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Side-by-Side Comparison Modal */}
      {compareModalOpen && comparedNurses.length > 0 && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-4xl w-full max-h-[90vh] overflow-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-serif text-xl font-semibold text-slate-900">
                Compare Selected Nurses
              </h3>
              <button
                type="button"
                onClick={() => setCompareModalOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">Attribute</th>
                  {comparedNurses.map((n) => (
                    <th key={n.id} className="py-2.5 px-3 font-semibold text-slate-900 text-sm">
                      {n.displayName}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="py-2.5 pr-4 text-slate-500">Hourly Rate</td>
                  {comparedNurses.map((n) => (
                    <td key={n.id} className="py-2.5 px-3 font-mono tabular-nums font-medium">
                      ${n.hourlyRate}/hr (min {n.minHours}h)
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 text-slate-500">Experience</td>
                  {comparedNurses.map((n) => (
                    <td key={n.id} className="py-2.5 px-3 font-mono tabular-nums">
                      {n.experienceYears} years · {n.completedShiftsCount} shifts
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 text-slate-500">Rating</td>
                  {comparedNurses.map((n) => (
                    <td key={n.id} className="py-2.5 px-3 font-mono tabular-nums">
                      {n.ratingAvg.toFixed(1)} / 5.0 ({n.reviewCount} reviews)
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 text-slate-500">Service Area</td>
                  {comparedNurses.map((n) => (
                    <td key={n.id} className="py-2.5 px-3">
                      {n.serviceArea}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 text-slate-500">Specialities</td>
                  {comparedNurses.map((n) => (
                    <td key={n.id} className="py-2.5 px-3">
                      {n.specialities.join(', ')}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 text-slate-500">Languages</td>
                  {comparedNurses.map((n) => (
                    <td key={n.id} className="py-2.5 px-3">
                      {n.languages.join(', ')}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 text-slate-500">Preferred Days</td>
                  {comparedNurses.map((n) => (
                    <td key={n.id} className="py-2.5 px-3">
                      {n.preferredDays.join(', ')} ({n.workingHoursStart}–{n.workingHoursEnd})
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 pr-4" />
                  {comparedNurses.map((n) => (
                    <td key={n.id} className="py-3 px-3">
                      <button
                        type="button"
                        onClick={() => {
                          setCompareModalOpen(false);
                          openBookingForNurse(n);
                        }}
                        className="px-3.5 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white font-medium rounded-lg whitespace-nowrap"
                      >
                        Book Nurse
                      </button>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Booking Request Modal */}
      {bookingNurse && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full max-h-[92vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-serif text-xl font-semibold text-slate-900">
                  Request Nursing Shift
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Booking with {bookingNurse.displayName} (${bookingNurse.hourlyRate}/hr · Min{' '}
                  {bookingNurse.minHours}h)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBookingNurse(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {patients.length === 0 ? (
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg space-y-3 text-xs text-amber-950">
                <p className="font-medium">No patient profile found on your account yet.</p>
                <p>
                  Create an older adult patient profile (address, medical notes, emergency contact)
                  before sending a booking request.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setBookingNurse(null);
                    onNavigateToFamilyPatients();
                  }}
                  className="px-3.5 py-2 bg-[#0F766E] text-white font-medium rounded-lg"
                >
                  Create Patient Profile
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitBooking} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Select Patient
                  </label>
                  <select
                    required
                    value={bookingPatientId}
                    onChange={(e) => setBookingPatientId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Choose patient...</option>
                    {patients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.fullName} — {p.area}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      <Calendar className="w-3 h-3 inline mr-1" />
                      Date
                    </label>
                    <input
                      type="date"
                      required
                      value={bookingDate}
                      onChange={(e) => setBookingDate(e.target.value)}
                      className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      <Clock className="w-3 h-3 inline mr-1" />
                      Start
                    </label>
                    <input
                      type="time"
                      required
                      value={bookingStart}
                      onChange={(e) => setBookingStart(e.target.value)}
                      className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">End</label>
                    <input
                      type="time"
                      required
                      value={bookingEnd}
                      onChange={(e) => setBookingEnd(e.target.value)}
                      className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Care Arrangement Plan
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['Single', 'Weekly', 'Monthly'] as PackageType[]).map((pkg) => (
                      <button
                        key={pkg}
                        type="button"
                        onClick={() => setPackageType(pkg)}
                        className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                          packageType === pkg
                            ? 'border-[#0F766E] bg-[#0F766E]/10 text-[#0F766E]'
                            : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {pkg}
                        {pkg === 'Weekly' ? ' (-5%)' : pkg === 'Monthly' ? ' (-12%)' : ''}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Shift Instructions for Nurse
                  </label>
                  <textarea
                    rows={2}
                    value={bookingNotes}
                    onChange={(e) => setBookingNotes(e.target.value)}
                    placeholder="e.g. Afternoon walk assistance, blood pressure check before tea."
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>

                {hasOverlap && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
                    Schedule conflict: This nurse already has an active booking during these hours.
                  </div>
                )}

                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>
                      Base Shift ({durationHours} hrs × ${bookingNurse.hourlyRate}/hr)
                    </span>
                    <span className="font-mono tabular-nums">${costBreakdown.base.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Platform Coordination Fee ({serviceFeePercent}%)</span>
                    <span className="font-mono tabular-nums">
                      ${costBreakdown.serviceFee.toFixed(2)}
                    </span>
                  </div>
                  {costBreakdown.discount > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>{packageType} Package Discount</span>
                      <span className="font-mono tabular-nums">
                        -${costBreakdown.discount.toFixed(2)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between font-semibold text-slate-900 pt-1.5 border-t border-slate-200 text-sm">
                    <span>Estimated Shift Total</span>
                    <span className="font-mono tabular-nums">${costBreakdown.total.toFixed(2)}</span>
                  </div>
                </div>

                <p className="text-[11px] text-slate-500 leading-relaxed">
                  {platformSettings.cancellationPolicy || DEFAULT_PLATFORM_SETTINGS.cancellationPolicy}
                </p>

                {bookingFeedback && (
                  <div
                    className={`p-3 rounded-lg text-xs border ${
                      bookingFeedback.type === 'error'
                        ? 'bg-red-50 border-red-200 text-red-800'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    }`}
                  >
                    {bookingFeedback.text}
                  </div>
                )}

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setBookingNurse(null)}
                    className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={bookingBusy || hasOverlap}
                    className="px-5 py-2 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 rounded-lg"
                  >
                    {bookingBusy ? 'Submitting...' : 'Submit Booking Request'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
