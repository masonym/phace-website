'use client';

import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  format,
  parseISO,
  addMonths,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  isSameDay,
  startOfWeek,
  endOfWeek,
  isAfter,
  isBefore,
  isSameMonth,
  startOfDay,
} from 'date-fns';
import { formatClinicTime, isOutsideClinicTimeZone } from '@/lib/utils/clinicTime';
import { ANY_STAFF_ID } from '@/lib/config/booking';

interface TimeSlot {
  startTime: string;
  endTime: string;
  available: boolean;
  staffId?: string;
  staffName?: string;
}

interface DateTimeSelectionProps {
  serviceId: string;
  variationId?: string;
  staffId: string;
  addons: string[];
  /** Previously chosen slot, so going back keeps the same day selected */
  initialDateTime?: string;
  onSelect: (dateTime: string, slot?: { staffId?: string; staffName?: string }) => void;
  onBack: () => void;
}

const loadingVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1 },
  exit: { opacity: 0 }
};

export default function DateTimeSelection({
  serviceId,
  variationId,
  staffId,
  addons,
  initialDateTime,
  onSelect,
  onBack,
}: DateTimeSelectionProps) {
  const [error, setError] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<Date | null>(() =>
    initialDateTime ? startOfDay(parseISO(initialDateTime)) : null
  );
  const [slotsByDate, setSlotsByDate] = useState<Record<string, TimeSlot[]>>({});
  const [loadedMonth, setLoadedMonth] = useState<string | null>(null);
  const [checkingDates, setCheckingDates] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [currentMonth, setCurrentMonth] = useState(() => {
    if (initialDateTime) return startOfMonth(parseISO(initialDateTime));

    const today = new Date();
    return isSameDay(today, endOfMonth(today))
      ? addMonths(startOfMonth(today), 1)
      : startOfMonth(today);
  });
  const WAITLIST_URL = process.env.NEXT_PUBLIC_WAITLIST_URL;

  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);
  const dates = eachDayOfInterval({ start: startOfWeek(monthStart), end: endOfWeek(monthEnd) });
  const maxDate = addMonths(startOfDay(new Date()), 4);
  const canGoToPrevMonth = isAfter(currentMonth, startOfMonth(new Date()));
  const canGoToNextMonth = isBefore(addMonths(currentMonth, 1), maxDate);
  const monthKey = format(currentMonth, 'yyyy-MM');

  // Until the person picks a month themselves, open on the first day that has openings
  const autoPick = useRef(!initialDateTime);
  const autoAdvanceCount = useRef(0);
  const [noAvailabilityFound, setNoAvailabilityFound] = useState(false);

  // Depend on strings, not the Date objects and addon array that are rebuilt every render:
  // those made this effect refetch after every response, in an endless loop.
  const addonsKey = addons.join(',');

  // One request loads the whole visible month; those same slots are used when a day is picked.
  useEffect(() => {
    let active = true;
    const load = async () => {
      setCheckingDates(true);
      setError(null);
      const params = new URLSearchParams({
        start: format(startOfMonth(currentMonth), 'yyyy-MM-dd'),
        end: format(endOfMonth(currentMonth), 'yyyy-MM-dd'),
        staffId,
        serviceId,
        ...(variationId && { variationId }),
        ...(addonsKey && { addons: addonsKey }),
      });

      try {
        const response = await fetch(`/api/booking/availability?${params}`);
        if (!response.ok) throw new Error('Failed to load availability');
        const data = await response.json() as { slotsByDate?: Record<string, TimeSlot[]> };
        if (!active) return;
        setSlotsByDate(data.slotsByDate ?? {});
        setLoadedMonth(monthKey);
      } catch {
        if (active) {
          setSlotsByDate({});
          setError('Failed to load availability. Please try again.');
        }
      } finally {
        if (active) setCheckingDates(false);
      }
    };

    void load();
    return () => { active = false; };
  }, [currentMonth, serviceId, variationId, staffId, addonsKey, monthKey, reloadKey]);

  useEffect(() => {
    if (!autoPick.current || checkingDates || loadedMonth !== monthKey) return;

    const firstAvailable = eachDayOfInterval({ start: startOfMonth(currentMonth), end: endOfMonth(currentMonth) })
      .find(date => (slotsByDate[format(date, 'yyyy-MM-dd')] ?? []).length > 0);

    if (firstAvailable) {
      autoPick.current = false;
      setSelectedDate(firstAvailable);
    } else if (canGoToNextMonth && autoAdvanceCount.current < 4) {
      autoAdvanceCount.current += 1;
      setCurrentMonth(prev => addMonths(prev, 1));
    } else {
      autoPick.current = false;
      setNoAvailabilityFound(true);
    }
  }, [checkingDates, loadedMonth, monthKey, currentMonth, slotsByDate, canGoToNextMonth]);

  const changeMonth = (delta: number) => {
    autoPick.current = false;
    setSelectedDate(null);
    setNoAvailabilityFound(false);
    setCurrentMonth(prev => addMonths(prev, delta));
  };

  const isDateSelectable = (date: Date) => {
    const today = startOfDay(new Date());

    // Check if date is today or in the future
    const isNotPast = isAfter(date, today) || isSameDay(date, today);

    // Check if the date is in the current calendar view
    const isInCurrentView = isSameMonth(date, currentMonth);

    const isInRange = isBefore(date, maxDate); // No need to check isAfter since we already check isNotPast
    const dateStr = format(date, 'yyyy-MM-dd');

    return isNotPast && isInCurrentView && isInRange && (slotsByDate[dateStr] ?? []).length > 0;
  };

  const selectedDateKey = selectedDate ? format(selectedDate, 'yyyy-MM-dd') : null;
  const availableTimeSlots = selectedDateKey ? slotsByDate[selectedDateKey] ?? [] : [];
  const retry = () => setReloadKey(key => key + 1);

  const dateButtonClass = (date: Date, selectable: boolean, selected: boolean) => {
    const classes = ['py-2 rounded-full text-sm'];
    const today = startOfDay(new Date());
    const past = isBefore(date, today) && !isSameDay(date, today);

    if (selected) classes.push('bg-accent text-white');
    if (!isSameMonth(date, currentMonth)) {
      classes.push('text-gray-300 opacity-0 cursor-default');
    } else if (past) {
      classes.push('text-gray-300 line-through cursor-not-allowed');
    } else if (selectable) {
      classes.push('hover:bg-accent/10');
    } else {
      classes.push('text-gray-300 cursor-not-allowed');
    }
    if (checkingDates) classes.push('animate-pulse');
    return classes.join(' ');
  };

  const timeSlotContent = () => {
    if (!selectedDate) {
      let message = 'Please select a date to view available time slots';
      if (noAvailabilityFound) message = "We don't have any openings in the next few months for this service.";
      if (checkingDates && !noAvailabilityFound) message = 'Finding the next available date...';
      return <div className="text-center py-8 text-gray-500"><p>{message}</p></div>;
    }

    if (checkingDates && availableTimeSlots.length === 0) {
      return <div className="text-center py-8 text-gray-500"><p>Loading time slots...</p></div>;
    }

    if (error) {
      return (
        <div className="text-center py-8">
          <p className="text-red-600 mb-3">{error}</p>
          <button onClick={retry} className="text-accent underline">Try again</button>
        </div>
      );
    }

    if (availableTimeSlots.length === 0) {
      return (
        <div className="text-center py-8 text-gray-600">
          <p>No available time slots for this date.</p>
        </div>
      );
    }

    return (
      <>
        <div className="grid grid-cols-2 gap-2">
          {availableTimeSlots.map((slot) => (
            <button
              key={slot.startTime}
              onClick={() => onSelect(slot.startTime, { staffId: slot.staffId, staffName: slot.staffName })}
              className={`py-3 px-4 rounded-lg text-center transition-colors ${
                initialDateTime === slot.startTime
                  ? 'bg-accent text-white'
                  : 'bg-[#F8E7E1] text-gray-900 hover:bg-accent hover:text-white'
              }`}
            >
              {formatClinicTime(slot.startTime, 'h:mm a')}
              {staffId === ANY_STAFF_ID && slot.staffName && (
                <span className="block text-xs opacity-80">with {slot.staffName.split(' ')[0]}</span>
              )}
            </button>
          ))}
        </div>
        {isOutsideClinicTimeZone() && (
          <p className="mt-3 text-xs text-gray-500 text-center">Times are shown in Pacific Time.</p>
        )}
      </>
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-4xl font-light text-center mb-2">Select Date & Time</h1>
        <p className="text-center text-gray-600 mb-8">
          Choose your preferred appointment date and time.
        </p>
      </div>

      {/* Back Button */}
      <button
        onClick={onBack}
        className="mb-8 text-accent hover:text-accent/80 transition-colors flex items-center"
      >
        <svg
          className="w-5 h-5 mr-2"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M15 19l-7-7 7-7"
          />
        </svg>
        Back
      </button>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        {/* Calendar */}
        <div className="bg-white rounded-xl p-6 shadow-sm h-fit relative">
          <AnimatePresence>
            {checkingDates && (
              <motion.div
                variants={loadingVariants}
                initial="hidden"
                animate="visible"
                exit="exit"
                transition={{ duration: 0.2 }}
                className="absolute inset-0 bg-gray-100/70 rounded-xl flex items-center justify-center z-10"
              >
                <div className="text-center">
                  <div className="inline-block animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-accent-soft mb-2"></div>
                  <p className="text-gray-600">Loading availability...</p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          <div className="mb-4 flex justify-between items-center">
            <h2 className="text-lg font-medium">
              {format(currentMonth, 'MMMM yyyy')}
            </h2>
            <div className="flex space-x-2">
              <button
                onClick={() => changeMonth(-1)}
                disabled={!canGoToPrevMonth}
                aria-label="Previous month"
                className="p-2 hover:bg-gray-100 rounded-full disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent"
              >
                ←
              </button>
              <button
                onClick={() => changeMonth(1)}
                disabled={!canGoToNextMonth}
                aria-label="Next month"
                className="p-2 hover:bg-gray-100 rounded-full disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent"
              >
                →
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
              <div key={day} className="text-center text-sm font-medium text-gray-500 py-2">
                {day}
              </div>
            ))}
            {dates.map((date, i) => {
              const isSelectable = !checkingDates && isDateSelectable(date);
              const isSelected = selectedDate !== null && isSameDay(date, selectedDate);

              return (
                <button
                  key={i}
                  onClick={() => isSelectable && setSelectedDate(date)}
                  disabled={!isSelectable}
                  className={dateButtonClass(date, isSelectable, isSelected)}
                >
                  {format(date, 'd')}
                </button>
              );
            })}
          </div>

          <div className="mt-4 flex flex-wrap gap-4 text-xs text-gray-600" aria-hidden="true">
            <span className="flex items-center gap-1.5">
              <span className="inline-block w-3 h-3 rounded-full border border-gray-300 bg-white" /> Available
            </span>
          </div>

          <div className="mt-4 text-sm text-gray-600">
            {error && (
              <div className="mt-2 p-2 bg-red-50 text-red-600 rounded">
                {error}
              </div>
            )}
          </div>
        </div>

        {/* Time Slots */}
        <div className="bg-white rounded-xl p-6 shadow-sm h-fit">
          <h2 className="text-lg font-medium mb-4">
            {selectedDate ? format(selectedDate, 'EEEE, MMMM d') : 'Select a Date'}
          </h2>

          {timeSlotContent()}

          {/* One waitlist prompt for every state, once there's something to react to.
              The waitlist itself is Square's, on the Square booking site */}
          {WAITLIST_URL && (selectedDate !== null || noAvailabilityFound) && !checkingDates && (
            <div className="mt-6 text-center text-sm text-gray-700 border-t border-gray-100 pt-4">
              <span>Don&apos;t see a date &amp; time that works for you? </span>
              <a
                href={WAITLIST_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-accent font-medium underline"
              >
                Join the waitlist
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
