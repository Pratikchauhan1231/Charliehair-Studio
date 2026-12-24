"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { Service, Barber } from "@/types";
import { SHOP_INFO } from "@/lib/services-data";
import {
  formatINR,
  formatTimeDisplay,
  formatDateDisplay,
  generateDailyTimeSlots,
  getTodayISTDateString,
  getCurrentISTTimeString,
} from "@/lib/utils";
import confetti from "canvas-confetti";
import {
  Calendar as CalendarIcon,
  User,
  CheckCircle,
  AlertCircle,
  Scissors,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  Phone,
  Mail,
  Loader2,
  Check,
  MessageCircle,
} from "lucide-react";

interface BookingFormProps {
  services: Service[];
  barbers: Barber[];
  preselectedServiceId?: string;
  preselectedBarberId?: string;
}

function addMinutesToSlot(slot: string, minsToAdd: number): string {
  const [h, m] = slot.split(":").map(Number);
  const total = h * 60 + m + minsToAdd;
  const nh = Math.floor(total / 60);
  const nm = total % 60;
  return `${String(nh).padStart(2, "0")}:${String(nm).padStart(2, "0")}`;
}

function slotToMinutes(slot: string): number {
  const [h, m] = slot.split(":").map(Number);
  return h * 60 + m;
}

export default function BookingForm({
  services,
  barbers,
  preselectedServiceId,
  preselectedBarberId,
}: BookingFormProps) {
  const [currentStep, setCurrentStep] = useState(1);

  // Only time-slot bookable services (exclude Annual Memberships / Passes)
  const bookableServices = useMemo(
    () => services.filter((s) => s.category !== "combo_memberships"),
    [services]
  );

  // Form State (supports multiple services)
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>(() =>
    preselectedServiceId && bookableServices.some((s) => s.id === preselectedServiceId)
      ? [preselectedServiceId]
      : []
  );
  const [selectedBarberId, setSelectedBarberId] = useState(
    preselectedBarberId || barbers[0]?.id || ""
  );
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedTime, setSelectedTime] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [notes, setNotes] = useState("");
  const [honeypot, setHoneypot] = useState("");

  // Async States
  const [busyTimes, setBusyTimes] = useState<string[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [confirmedBooking, setConfirmedBooking] = useState<any>(null);

  // Selected services objects & totals
  const selectedServices = useMemo(
    () => bookableServices.filter((s) => selectedServiceIds.includes(s.id)),
    [bookableServices, selectedServiceIds]
  );

  const totalPrice = useMemo(
    () => selectedServices.reduce((sum, s) => sum + s.price, 0),
    [selectedServices]
  );

  const totalDuration = useMemo(
    () => selectedServices.reduce((sum, s) => sum + (s.duration || 30), 0),
    [selectedServices]
  );

  const isLongPackage = totalDuration > 240;

  // Filter stylists by selected services' gender requirements
  const compatibleBarbers = useMemo(() => {
    const hasMenOnly = selectedServices.some((s) => s.gender === "men");
    const hasWomenOnly = selectedServices.some((s) => s.gender === "women");

    return barbers.filter((b) => {
      if (hasMenOnly && hasWomenOnly) return b.clientType === "unisex";
      if (hasMenOnly) return b.clientType === "men" || b.clientType === "unisex";
      if (hasWomenOnly) return b.clientType === "women" || b.clientType === "unisex";
      return true;
    });
  }, [barbers, selectedServices]);

  // Keep selectedBarberId valid when services change
  useEffect(() => {
    if (
      compatibleBarbers.length > 0 &&
      !compatibleBarbers.some((b) => b.id === selectedBarberId)
    ) {
      setSelectedBarberId(compatibleBarbers[0].id);
    }
  }, [compatibleBarbers, selectedBarberId]);

  // Update selected service if preselected prop changes
  useEffect(() => {
    if (
      preselectedServiceId &&
      bookableServices.some((s) => s.id === preselectedServiceId)
    ) {
      setSelectedServiceIds([preselectedServiceId]);
      setErrorMessage("");
    }
  }, [preselectedServiceId, bookableServices]);

  // Update selected barber if preselected prop changes
  useEffect(() => {
    if (preselectedBarberId && barbers.some((b) => b.id === preselectedBarberId)) {
      setSelectedBarberId(preselectedBarberId);
      setErrorMessage("");
    }
  }, [preselectedBarberId, barbers]);

  // Set default date in IST
  useEffect(() => {
    const currentIST = getCurrentISTTimeString();
    const defaultDate =
      currentIST >= "20:30" ? getTodayISTDateString(1) : getTodayISTDateString(0);
    setSelectedDate(defaultDate);
  }, []);

  // Fetch busy slots helper
  const fetchBusySlots = useCallback(async (barberId: string, date: string) => {
    if (!barberId || !date) return;
    setLoadingSlots(true);
    setBusyTimes([]);
    try {
      const res = await fetch(
        `/api/bookings?barber_id=${encodeURIComponent(barberId)}&date=${encodeURIComponent(date)}`,
        { cache: "no-store" }
      );
      const data = await res.json();
      if (res.ok && Array.isArray(data.busyTimes)) {
        setBusyTimes(data.busyTimes);
      }
    } catch (err) {
      console.error("Failed to load booked slots", err);
    } finally {
      setLoadingSlots(false);
    }
  }, []);

  useEffect(() => {
    if (selectedBarberId && selectedDate) {
      setSelectedTime("");
      fetchBusySlots(selectedBarberId, selectedDate);
    }
  }, [selectedBarberId, selectedDate, fetchBusySlots]);

  const toggleService = (id: string) => {
    setSelectedServiceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
    setErrorMessage("");
  };

  const selectedBarber = barbers.find((b) => b.id === selectedBarberId);
  const allSlots = generateDailyTimeSlots(9, 21, 30);
  const todayStr = getTodayISTDateString(0);
  const maxDateStr = getTodayISTDateString(30);
  const currentISTTime = getCurrentISTTimeString();
  const isSelectedDateToday = selectedDate === todayStr;

  // Check if a start slot can fit the entire combined duration before 21:00 without hitting busyTimes
  const isSlotAvailableForDuration = (startSlot: string): boolean => {
    const duration = Math.max(30, totalDuration);
    const startMins = slotToMinutes(startSlot);
    if (startMins + duration > 21 * 60) return false;
    if (isSelectedDateToday && startSlot <= currentISTTime) return false;

    const blocksNeeded = Math.ceil(duration / 30);
    for (let i = 0; i < blocksNeeded; i++) {
      const checkSlot = addMinutesToSlot(startSlot, i * 30);
      if (busyTimes.includes(checkSlot)) return false;
    }
    return true;
  };

  const combinedServiceNames = selectedServices.map((s) => s.name).join(" + ");

  // Submission handler
  const handleBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage("");

    const trimmedName = customerName.trim();
    const trimmedPhone = customerPhone.trim();
    const trimmedEmail = customerEmail.trim();

    if (selectedServiceIds.length === 0 || !selectedBarberId || !selectedDate || !selectedTime) {
      setErrorMessage("Please complete service, stylist, date, and time selection.");
      return;
    }

    if (trimmedName.length < 2) {
      setErrorMessage("Please enter your full name (at least 2 characters).");
      return;
    }

    const phoneDigits = trimmedPhone.replace(/\D/g, "");
    if (!/^[+\d\s\-().]+$/.test(trimmedPhone) || phoneDigits.length < 7 || phoneDigits.length > 15) {
      setErrorMessage("Please enter a valid 10-digit phone or WhatsApp number.");
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMessage("Please enter a valid email address.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          service_id: selectedServiceIds[0],
          service_ids: selectedServiceIds,
          barber_id: selectedBarberId,
          customer_name: trimmedName,
          customer_phone: trimmedPhone,
          customer_email: trimmedEmail,
          date: selectedDate,
          time: selectedTime,
          notes: notes.trim(),
          website: honeypot,
        }),
      });

      const contentType = response.headers.get("content-type") || "";
      const result = contentType.includes("application/json")
        ? await response.json()
        : { error: `Server returned status ${response.status}. Please try again.` };

      if (!response.ok) {
        if (response.status === 409) {
          setSelectedTime("");
          fetchBusySlots(selectedBarberId, selectedDate);
        }
        throw new Error(result.error || "Failed to confirm booking.");
      }

      setConfirmedBooking(result.booking);
      setCurrentStep(5);
      fetchBusySlots(selectedBarberId, selectedDate);

      try {
        confetti({
          particleCount: 120,
          spread: 70,
          origin: { y: 0.6 },
          colors: ["#C9A227", "#FAF7F2", "#DFBA4E"],
        });
      } catch {
        // Safe fallback
      }
    } catch (err: any) {
      const msg = String(err?.message || "");
      if (msg.toLowerCase().includes("failed to fetch")) {
        setErrorMessage("Unable to reach the booking server. Please check your connection and try again.");
      } else {
        setErrorMessage(msg || "An unexpected error occurred. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section id="booking" className="py-24 bg-charcoal-900 relative border-t border-charcoal-800">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Title */}
        <div className="text-center mb-10">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-gold-500/10 border border-gold-500/20 text-gold-400 text-xs font-semibold uppercase tracking-wider mb-3">
            <Sparkles className="w-3.5 h-3.5" />
            Seamless Online Booking
          </div>
          <h2 className="font-serif text-3xl sm:text-4xl font-bold text-offwhite mb-3">
            Reserve Your Chair
          </h2>
          <p className="text-muted text-sm max-w-lg mx-auto">
            Select one or more treatments, choose your specialist, and pick an open slot. Instant confirmation &amp; zero double-booking.
          </p>
        </div>

        {/* Multi-step Progress Bar */}
        {currentStep < 5 && (
          <div className="mb-10 max-w-xl mx-auto">
            <div className="flex items-center justify-between text-xs font-semibold text-muted mb-2">
              <span className={currentStep >= 1 ? "text-gold-400 font-bold" : ""}>1. Services</span>
              <span className={currentStep >= 2 ? "text-gold-400 font-bold" : ""}>2. Specialist</span>
              <span className={currentStep >= 3 ? "text-gold-400 font-bold" : ""}>3. Date &amp; Time</span>
              <span className={currentStep >= 4 ? "text-gold-400 font-bold" : ""}>4. Your Details</span>
            </div>
            <div className="h-1.5 w-full bg-charcoal-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-gold-500 to-gold-400 transition-all duration-300"
                style={{ width: `${(currentStep / 4) * 100}%` }}
              />
            </div>
          </div>
        )}

        {/* Step Container */}
        <div className="bg-charcoal-850 border border-charcoal-700/80 rounded-2xl p-6 sm:p-10 shadow-2xl relative">
          {errorMessage && (
            <div className="mb-6 p-4 bg-red-950/60 border border-red-500/40 rounded-xl flex items-center gap-3 text-red-200 text-xs sm:text-sm animate-fade-in">
              <AlertCircle className="w-5 h-5 flex-shrink-0 text-red-400" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* STEP 1: CHOOSE ONE OR MORE SERVICES */}
          {currentStep === 1 && (
            <div className="space-y-6 animate-fade-in">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h3 className="font-serif text-xl font-bold text-offwhite flex items-center gap-2">
                  <Scissors className="w-5 h-5 text-gold-500" />
                  Select Your Treatments (Multi-Select)
                </h3>
                {selectedServices.length > 0 && (
                  <span className="text-xs font-semibold text-gold-400 bg-gold-500/10 border border-gold-500/30 px-3 py-1 rounded-full">
                    {selectedServices.length} selected • {totalDuration} mins • {formatINR(totalPrice)}
                  </span>
                )}
              </div>

              <div className="max-h-96 overflow-y-auto pr-2 space-y-3 custom-scrollbar">
                {bookableServices.map((service) => {
                  const isChecked = selectedServiceIds.includes(service.id);
                  return (
                    <div
                      key={service.id}
                      onClick={() => toggleService(service.id)}
                      className={`p-4 rounded-xl border cursor-pointer transition-all flex items-center justify-between gap-3 ${
                        isChecked
                          ? "bg-gold-500/10 border-gold-500 shadow-md shadow-gold-500/10"
                          : "bg-charcoal-900 border-charcoal-750 hover:border-gold-500/40"
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className={`mt-0.5 w-5 h-5 rounded flex items-center justify-center border flex-shrink-0 ${
                            isChecked
                              ? "bg-gold-500 border-gold-500 text-charcoal-950"
                              : "border-charcoal-600 bg-charcoal-850"
                          }`}
                        >
                          {isChecked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </div>
                        <div>
                          <div className="flex items-center gap-2 mb-1 flex-wrap">
                            <span className="font-semibold text-sm text-offwhite">{service.name}</span>
                            <span className="text-[10px] bg-charcoal-800 text-muted px-2 py-0.5 rounded">
                              {service.duration} mins
                            </span>
                          </div>
                          <p className="text-xs text-muted line-clamp-1">{service.description}</p>
                        </div>
                      </div>

                      <div className="text-right pl-2 flex-shrink-0">
                        <span className="font-serif text-base font-bold text-gold-400">
                          {formatINR(service.price)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {isLongPackage && (
                <div className="p-4 rounded-xl bg-gold-500/10 border border-gold-500/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
                  <span className="text-beige-100">
                    Your selection totals <strong>{totalDuration} mins ({(totalDuration / 60).toFixed(1)} hrs)</strong>. For packages over 4 hours, we recommend calling to confirm your preferred day.
                  </span>
                  <a
                    href={`tel:${SHOP_INFO.phone.replace(/\s+/g, "")}`}
                    className="inline-flex items-center gap-1.5 bg-gold-500 text-charcoal-950 font-bold px-4 py-2 rounded-full whitespace-nowrap"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    Call to Confirm
                  </a>
                </div>
              )}

              <div className="flex items-center justify-between pt-4 border-t border-charcoal-750 gap-3 flex-wrap">
                <span className="text-[11px] text-muted">
                  Looking for Annual Passes?{" "}
                  <a href="#services" className="text-gold-400 underline">
                    Inquire via WhatsApp in Services
                  </a>
                </span>
                <button
                  type="button"
                  disabled={selectedServiceIds.length === 0}
                  onClick={() => {
                    setErrorMessage("");
                    setCurrentStep(2);
                  }}
                  className="inline-flex items-center gap-2 bg-gold-500 hover:bg-gold-400 disabled:opacity-40 disabled:cursor-not-allowed text-charcoal-950 font-bold px-6 py-2.5 rounded-full text-xs uppercase tracking-wider transition-all"
                >
                  Continue to Stylist
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: CHOOSE COMPATIBLE BARBER / STYLIST */}
          {currentStep === 2 && (
            <div className="space-y-6 animate-fade-in">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h3 className="font-serif text-xl font-bold text-offwhite flex items-center gap-2">
                  <User className="w-5 h-5 text-gold-500" />
                  Select Your Artist
                </h3>
                <span className="text-xs text-gold-400">
                  {combinedServiceNames} ({totalDuration} mins) • {formatINR(totalPrice)}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {compatibleBarbers.map((barber) => (
                  <div
                    key={barber.id}
                    onClick={() => {
                      setSelectedBarberId(barber.id);
                      setErrorMessage("");
                    }}
                    className={`p-4 rounded-xl border cursor-pointer transition-all flex items-center gap-4 ${
                      selectedBarberId === barber.id
                        ? "bg-gold-500/10 border-gold-500 shadow-md shadow-gold-500/10"
                        : "bg-charcoal-900 border-charcoal-750 hover:border-gold-500/40"
                    }`}
                  >
                    <img
                      src={barber.image}
                      alt={barber.name}
                      className="w-14 h-14 rounded-full object-cover border-2 border-charcoal-700"
                    />
                    <div>
                      <h4 className="font-bold text-sm text-offwhite">{barber.name}</h4>
                      <span
                        className={`inline-block text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded mt-1 border ${
                          barber.clientType === "men"
                            ? "bg-charcoal-800 text-offwhite border-charcoal-700"
                            : barber.clientType === "women"
                            ? "bg-pink-950/80 text-pink-300 border-pink-800/50"
                            : "bg-gold-500/15 text-gold-400 border-gold-500/30"
                        }`}
                      >
                        {barber.clientType === "men"
                          ? "Men Only"
                          : barber.clientType === "women"
                          ? "Female Only"
                          : "Unisex (Men & Women)"}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between pt-4 border-t border-charcoal-750">
                <button
                  type="button"
                  onClick={() => setCurrentStep(1)}
                  className="inline-flex items-center gap-2 text-xs font-semibold text-muted hover:text-offwhite"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back to Services
                </button>
                <button
                  type="button"
                  disabled={!selectedBarberId}
                  onClick={() => {
                    setErrorMessage("");
                    setCurrentStep(3);
                  }}
                  className="inline-flex items-center gap-2 bg-gold-500 hover:bg-gold-400 disabled:opacity-40 text-charcoal-950 font-bold px-6 py-2.5 rounded-full text-xs uppercase tracking-wider transition-all"
                >
                  Choose Date &amp; Time
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: CHOOSE DATE & AVAILABLE TIME SLOT */}
          {currentStep === 3 && (
            <div className="space-y-6 animate-fade-in">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h3 className="font-serif text-xl font-bold text-offwhite flex items-center gap-2">
                  <CalendarIcon className="w-5 h-5 text-gold-500" />
                  Pick Date &amp; Free Slot
                </h3>
                <span className="text-xs text-muted">
                  With {selectedBarber?.name} • {totalDuration} mins
                </span>
              </div>

              {isLongPackage && (
                <div className="p-4 rounded-xl bg-gold-500/10 border border-gold-500/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
                  <span className="text-beige-100">
                    For multi-hour packages ({totalDuration} mins), you can also call or WhatsApp us directly to coordinate your sitting.
                  </span>
                  <div className="flex items-center gap-2">
                    <a
                      href={`tel:${SHOP_INFO.phone.replace(/\s+/g, "")}`}
                      className="inline-flex items-center gap-1 bg-charcoal-800 border border-gold-500/40 text-gold-400 font-semibold px-3 py-1.5 rounded-full"
                    >
                      <Phone className="w-3 h-3" /> Call
                    </a>
                    <a
                      href={`https://wa.me/${SHOP_INFO.whatsappNumber}?text=${encodeURIComponent(`Hi Charlie Hair Studio, I want to confirm a slot for ${combinedServiceNames} on ${selectedDate}.`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 bg-green-700 text-white font-semibold px-3 py-1.5 rounded-full"
                    >
                      <MessageCircle className="w-3 h-3" /> WhatsApp
                    </a>
                  </div>
                </div>
              )}

              {/* Date Input */}
              <div className="bg-charcoal-900 p-4 rounded-xl border border-charcoal-750">
                <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-2">
                  Select Date
                </label>
                <input
                  type="date"
                  min={todayStr}
                  max={maxDateStr}
                  value={selectedDate}
                  onChange={(e) => {
                    if (e.target.value) {
                      setSelectedDate(e.target.value);
                      setErrorMessage("");
                    }
                  }}
                  className="w-full bg-charcoal-850 border border-charcoal-700 rounded-lg px-4 py-2.5 text-sm text-offwhite focus:border-gold-500 focus:outline-none"
                />
              </div>

              {/* Slots Section */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <label className="text-xs font-semibold uppercase tracking-wider text-muted">
                    Available Time Slots ({formatDateDisplay(selectedDate)})
                  </label>
                  {loadingSlots && (
                    <span className="flex items-center gap-1.5 text-xs text-gold-400">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Checking slots...
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2.5 max-h-60 overflow-y-auto pr-1">
                  {allSlots.map((slot) => {
                    const isAvailable = isSlotAvailableForDuration(slot);
                    const isDisabled = !isAvailable;
                    const isSelected = selectedTime === slot;

                    return (
                      <button
                        key={slot}
                        type="button"
                        disabled={isDisabled}
                        onClick={() => {
                          setSelectedTime(slot);
                          setErrorMessage("");
                        }}
                        className={`py-2 px-1 text-center rounded-lg text-xs font-medium transition-all ${
                          isDisabled
                            ? "bg-charcoal-800/40 text-charcoal-600 line-through cursor-not-allowed border border-charcoal-800"
                            : isSelected
                            ? "bg-gold-500 text-charcoal-950 font-bold shadow-md shadow-gold-500/20"
                            : "bg-charcoal-900 text-beige-100 border border-charcoal-750 hover:border-gold-500/50"
                        }`}
                      >
                        {formatTimeDisplay(slot)}
                      </button>
                    );
                  })}
                </div>
                {allSlots.every((slot) => !isSlotAvailableForDuration(slot)) ? (
                  <p className="text-xs text-gold-400 mt-3">
                    No slots available for a {totalDuration}-min session on this date — please select another date above.
                  </p>
                ) : (
                  <p className="text-[11px] text-muted mt-2">
                    * Slots that cannot fit your full {totalDuration}-minute session are disabled to prevent double-booking.
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between pt-4 border-t border-charcoal-750">
                <button
                  type="button"
                  onClick={() => setCurrentStep(2)}
                  className="inline-flex items-center gap-2 text-xs font-semibold text-muted hover:text-offwhite"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back
                </button>
                <button
                  type="button"
                  disabled={!selectedTime}
                  onClick={() => {
                    setErrorMessage("");
                    setCurrentStep(4);
                  }}
                  className="inline-flex items-center gap-2 bg-gold-500 hover:bg-gold-400 disabled:opacity-40 text-charcoal-950 font-bold px-6 py-2.5 rounded-full text-xs uppercase tracking-wider transition-all"
                >
                  Enter Your Details
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 4: CLIENT CONTACT DETAILS & FINAL CONFIRM */}
          {currentStep === 4 && (
            <form onSubmit={handleBookingSubmit} className="space-y-6 animate-fade-in">
              <h3 className="font-serif text-xl font-bold text-offwhite flex items-center gap-2">
                <User className="w-5 h-5 text-gold-500" />
                Your Contact Information
              </h3>

              {/* Honeypot field to catch automated spam bots */}
              <div className="hidden" aria-hidden="true">
                <label htmlFor="website-field">Website</label>
                <input
                  id="website-field"
                  type="text"
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                />
              </div>

              {/* Booking Summary Pill */}
              <div className="p-4 rounded-xl bg-charcoal-900 border border-gold-500/30 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <span className="text-muted block">Selected Services ({totalDuration} mins)</span>
                  <span className="font-bold text-offwhite">{combinedServiceNames}</span>
                </div>
                <div>
                  <span className="text-muted block">Stylist</span>
                  <span className="font-bold text-offwhite">{selectedBarber?.name}</span>
                </div>
                <div>
                  <span className="text-muted block">Date &amp; Time</span>
                  <span className="font-bold text-gold-400">
                    {formatDateDisplay(selectedDate)} at {formatTimeDisplay(selectedTime)}
                  </span>
                </div>
                <div>
                  <span className="text-muted block">Estimated Price</span>
                  <span className="font-serif font-bold text-gold-400 text-sm">
                    {formatINR(totalPrice)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    placeholder="e.g. Rahul Sharma"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full bg-charcoal-900 border border-charcoal-700 rounded-lg px-4 py-2.5 text-sm text-offwhite focus:border-gold-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                    Phone / WhatsApp Number *
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                    <input
                      type="tel"
                      required
                      placeholder="+91 98765 43210"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      className="w-full bg-charcoal-900 border border-charcoal-700 rounded-lg pl-10 pr-4 py-2.5 text-sm text-offwhite focus:border-gold-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                    Email Address (For instant confirmation) *
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                    <input
                      type="email"
                      required
                      placeholder="name@example.com"
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      className="w-full bg-charcoal-900 border border-charcoal-700 rounded-lg pl-10 pr-4 py-2.5 text-sm text-offwhite focus:border-gold-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                    Special Requests or Hair Notes (Optional)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={500}
                    placeholder="e.g. Skin fade with textured top, or allergy notes..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full bg-charcoal-900 border border-charcoal-700 rounded-lg px-4 py-2 text-sm text-offwhite focus:border-gold-500 focus:outline-none resize-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-4 border-t border-charcoal-750">
                <button
                  type="button"
                  onClick={() => setCurrentStep(3)}
                  className="inline-flex items-center gap-2 text-xs font-semibold text-muted hover:text-offwhite"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 bg-gradient-to-r from-gold-500 to-gold-600 hover:from-gold-400 hover:to-gold-500 text-charcoal-950 font-bold px-8 py-3 rounded-full text-xs uppercase tracking-wider shadow-lg shadow-gold-500/20 transition-all disabled:opacity-50"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Reserving Slot...
                    </>
                  ) : (
                    <>
                      <CheckCircle className="w-4 h-4" />
                      Confirm Booking
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* STEP 5: SUCCESS / CONFIRMATION SCREEN */}
          {currentStep === 5 && (
            <div className="text-center py-6 space-y-6 animate-fade-in">
              <div className="w-16 h-16 bg-gold-500/15 border-2 border-gold-500 rounded-full flex items-center justify-center mx-auto text-gold-400">
                <CheckCircle className="w-8 h-8" />
              </div>

              <div>
                <h3 className="font-serif text-2xl sm:text-3xl font-bold text-offwhite mb-2">
                  Appointment Confirmed!
                </h3>
                <p className="text-xs sm:text-sm text-muted max-w-md mx-auto">
                  Thank you, <strong className="text-offwhite">{customerName}</strong>. A confirmation email has been dispatched to <strong className="text-gold-400">{customerEmail}</strong>.
                </p>
              </div>

              {/* Ticket Card */}
              <div className="bg-charcoal-900 border border-gold-500/40 rounded-xl p-6 max-w-md mx-auto text-left space-y-3 shadow-xl">
                <div className="flex items-center justify-between border-b border-charcoal-800 pb-3">
                  <span className="text-xs text-muted uppercase tracking-wider">Booking Ref</span>
                  <span className="font-mono text-xs font-bold text-gold-400">
                    {confirmedBooking?.id || "CH-" + Math.floor(100000 + Math.random() * 900000)}
                  </span>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="flex justify-between gap-4">
                    <span className="text-muted">Treatments:</span>
                    <span className="font-semibold text-offwhite text-right">{combinedServiceNames}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted">Duration:</span>
                    <span className="font-semibold text-offwhite">{totalDuration} mins</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted">Stylist:</span>
                    <span className="font-semibold text-offwhite">{selectedBarber?.name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted">Date:</span>
                    <span className="font-semibold text-offwhite">{formatDateDisplay(selectedDate)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted">Time:</span>
                    <span className="font-semibold text-gold-400">{formatTimeDisplay(selectedTime)}</span>
                  </div>
                  <div className="flex justify-between border-t border-charcoal-800 pt-2">
                    <span className="text-muted">Total (Pay at Salon):</span>
                    <span className="font-serif font-bold text-base text-gold-400">
                      {formatINR(totalPrice)}
                    </span>
                  </div>
                </div>

                <div className="pt-2 text-[11px] text-muted/80 text-center">
                  📍 15, Ratnanjali Solitaire, Prernatirth Derasar Rd, Jodhpur Village, Ahmedabad
                </div>
              </div>

              <div className="pt-4 flex flex-col sm:flex-row items-center justify-center gap-3">
                <button
                  onClick={() => {
                    setCurrentStep(1);
                    setSelectedTime("");
                    setConfirmedBooking(null);
                  }}
                  className="w-full sm:w-auto px-6 py-2.5 rounded-full bg-charcoal-800 hover:bg-charcoal-700 text-offwhite text-xs font-semibold transition-colors"
                >
                  Book Another Service
                </button>
                <a
                  href={`https://wa.me/919624969690?text=Hi%20Charlie%20Hair%20Studio,%20I%20just%20booked%20an%20appointment%20for%20${encodeURIComponent(
                    combinedServiceNames || "Service"
                  )}%20on%20${selectedDate}%20at%20${selectedTime}.`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full sm:w-auto px-6 py-2.5 rounded-full bg-green-600 hover:bg-green-500 text-white text-xs font-semibold transition-colors inline-flex items-center justify-center gap-2"
                >
                  Notify via WhatsApp
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
