import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon, Clock, AlertTriangle } from 'lucide-react';
import { Booking } from '../types/carenest';

interface ShiftCalendarProps {
  bookings: Booking[];
  perspective: 'family' | 'nurse';
  onSelectBooking?: (booking: Booking) => void;
}

type CalendarView = 'day' | 'week' | 'month';

function formatDateISO(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addDays(d: Date, days: number): Date {
  const next = new Date(d);
  next.setDate(next.getDate() + days);
  return next;
}

function statusBorderColor(status: Booking['status']): string {
  switch (status) {
    case 'Accepted':
    case 'InProgress':
      return 'border-emerald-300 bg-emerald-50/70 text-emerald-950';
    case 'Completed':
      return 'border-slate-300 bg-slate-100 text-slate-900';
    case 'Pending':
    case 'ReplacementRequested':
      return 'border-amber-300 bg-amber-50/70 text-amber-950';
    default:
      return 'border-red-200 bg-red-50/60 text-red-900';
  }
}

export function ShiftCalendar({ bookings, perspective, onSelectBooking }: ShiftCalendarProps) {
  const [view, setView] = useState<CalendarView>('week');
  const [anchorDate, setAnchorDate] = useState<Date>(new Date());

  const anchorIso = formatDateISO(anchorDate);

  // Detect any overlapping active shifts for conflict awareness
  const conflictIds = useMemo(() => {
    const conflicts = new Set<string>();
    const active = bookings.filter((b) =>
      ['Pending', 'Accepted', 'InProgress'].includes(b.status)
    );
    for (let i = 0; i < active.length; i++) {
      for (let j = i + 1; j < active.length; j++) {
        const a = active[i];
        const b = active[j];
        if (a.date === b.date && a.startTime < b.endTime && b.startTime < a.endTime) {
          if (a.id) conflicts.add(a.id);
          if (b.id) conflicts.add(b.id);
        }
      }
    }
    return conflicts;
  }, [bookings]);

  const weekDays = useMemo(() => {
    const start = new Date(anchorDate);
    const day = start.getDay();
    start.setDate(start.getDate() - day);
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [anchorDate]);

  const monthDays = useMemo(() => {
    const first = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1);
    const startOffset = first.getDay();
    const gridStart = addDays(first, -startOffset);
    return Array.from({ length: 35 }, (_, i) => addDays(gridStart, i));
  }, [anchorDate]);

  const stepAnchor = (dir: -1 | 1) => {
    if (view === 'day') setAnchorDate((d) => addDays(d, dir));
    else if (view === 'week') setAnchorDate((d) => addDays(d, dir * 7));
    else setAnchorDate((d) => new Date(d.getFullYear(), d.getMonth() + dir, 1));
  };

  const renderShiftChip = (b: Booking) => {
    const hasConflict = b.id ? conflictIds.has(b.id) : false;
    return (
      <button
        key={b.id || `${b.date}-${b.startTime}`}
        type="button"
        onClick={() => onSelectBooking?.(b)}
        className={`w-full text-left p-2 rounded-lg border text-xs transition-colors hover:brightness-95 ${statusBorderColor(
          b.status
        )}`}
      >
        <div className="flex items-center justify-between gap-1 font-mono tabular-nums font-medium">
          <span>
            {b.startTime}–{b.endTime}
          </span>
          {hasConflict && (
            <span title="Overlapping shift conflict" className="text-red-700 inline-flex items-center gap-0.5">
              <AlertTriangle className="w-3 h-3" />
              Conflict
            </span>
          )}
        </div>
        <div className="font-medium truncate mt-0.5">
          {perspective === 'family' ? b.nurseName : b.patientName}
        </div>
        <div className="text-[11px] opacity-80 truncate">
          {b.status} · {b.durationHours}h
        </div>
      </button>
    );
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <CalendarIcon className="w-4 h-4 text-[#0F766E]" />
          <h3 className="text-base font-semibold text-slate-900">
            {perspective === 'family' ? 'Patient Care Schedule' : 'Assigned Shift Schedule'}
          </h3>
          {conflictIds.size > 0 && (
            <span className="text-xs font-medium text-red-700 inline-flex items-center gap-1 ml-2">
              <AlertTriangle className="w-3.5 h-3.5" />
              Schedule overlap detected
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['day', 'week', 'month'] as CalendarView[]).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setView(v)}
                className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap shrink-0 ${
                  view === v
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {v}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => stepAnchor(-1)}
              aria-label="Previous period"
              className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-700"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setAnchorDate(new Date())}
              className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-700 whitespace-nowrap shrink-0"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => stepAnchor(1)}
              aria-label="Next period"
              className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-700"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <div className="text-xs text-slate-500 font-mono tabular-nums">
        {view === 'day'
          ? anchorDate.toLocaleDateString('en-US', {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
              year: 'numeric',
            })
          : view === 'week'
          ? `Week of ${weekDays[0].toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${weekDays[6].toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
          : anchorDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
      </div>

      {view === 'day' && (
        <div className="space-y-2 border-t border-slate-100 pt-3">
          {bookings.filter((b) => b.date === anchorIso).length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500">
              No shifts scheduled for {anchorIso}.
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 gap-3">
              {bookings.filter((b) => b.date === anchorIso).map(renderShiftChip)}
            </div>
          )}
        </div>
      )}

      {view === 'week' && (
        <div className="grid grid-cols-1 md:grid-cols-7 gap-2 border-t border-slate-100 pt-3">
          {weekDays.map((dayDate) => {
            const iso = formatDateISO(dayDate);
            const dayBookings = bookings.filter((b) => b.date === iso);
            const isToday = iso === formatDateISO(new Date());
            return (
              <div
                key={iso}
                className={`min-h-[120px] rounded-lg border p-2 space-y-2 ${
                  isToday ? 'border-[#0F766E]/40 bg-[#0F766E]/[0.03]' : 'border-slate-200 bg-slate-50/40'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700">
                    {dayDate.toLocaleDateString('en-US', { weekday: 'short' })}
                  </span>
                  <span className="font-mono tabular-nums text-slate-500">
                    {dayDate.getDate()}
                  </span>
                </div>
                <div className="space-y-1.5">
                  {dayBookings.map(renderShiftChip)}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {view === 'month' && (
        <div className="space-y-2 border-t border-slate-100 pt-3">
          <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-slate-500 pb-1">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {monthDays.map((dayDate) => {
              const iso = formatDateISO(dayDate);
              const inMonth = dayDate.getMonth() === anchorDate.getMonth();
              const dayBookings = bookings.filter((b) => b.date === iso);
              return (
                <div
                  key={iso}
                  className={`min-h-[84px] rounded-lg border p-1.5 space-y-1 ${
                    inMonth ? 'border-slate-200 bg-white' : 'border-slate-100 bg-slate-50/50 opacity-60'
                  }`}
                >
                  <div className="text-[11px] font-mono tabular-nums text-slate-600 text-right">
                    {dayDate.getDate()}
                  </div>
                  {dayBookings.slice(0, 2).map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => onSelectBooking?.(b)}
                      className="w-full text-left px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#0F766E]/10 text-[#0F766E] truncate hover:bg-[#0F766E]/20"
                    >
                      <Clock className="w-2.5 h-2.5 inline mr-1" />
                      {b.startTime} {perspective === 'family' ? b.nurseName.split(',')[0] : b.patientName}
                    </button>
                  ))}
                  {dayBookings.length > 2 && (
                    <div className="text-[10px] text-slate-500 px-1">
                      +{dayBookings.length - 2} more
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
