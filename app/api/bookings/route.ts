import { NextResponse } from "next/server";
import {
  getSupabaseServerClient,
  hasServiceRoleKey,
  isSupabaseUnavailableError,
} from "@/lib/supabase/server";
import { sendBookingConfirmationEmail } from "@/lib/email";
import { INITIAL_SERVICES, INITIAL_BARBERS } from "@/lib/services-data";
import { getTodayISTDateString } from "@/lib/utils";

export const dynamic = "force-dynamic";

// ─── Security & Validation Constants ──────────────────────────────────────────
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_ALLOWED_CHARS = /^[+\d\s\-().]+$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)(:[0-5]\d)?$/;

const VALID_BARBER_IDS = INITIAL_BARBERS.map((b) => b.id);
const VALID_STATUSES = ["confirmed", "cancelled", "completed", "pending"];
const ADMIN_SECRET = process.env.ADMIN_SECRET || "charlie-admin-2024";

// Working hours: 9:00 AM – 9:00 PM (slots 09:00 through 20:30)
const OPEN_HOUR = 9;
const CLOSE_HOUR = 21;

// Simple in-memory rate limiter: email → timestamps[]
const bookingRateMap = new Map<string, number[]>();

function isRateLimited(email: string): boolean {
  const now = Date.now();
  const ONE_HOUR = 60 * 60 * 1000;
  const times = (bookingRateMap.get(email) || []).filter((t) => now - t < ONE_HOUR);
  bookingRateMap.set(email, times);
  return times.length >= 10;
}

function recordBookingAttempt(email: string): void {
  const now = Date.now();
  const ONE_HOUR = 60 * 60 * 1000;
  const times = (bookingRateMap.get(email) || []).filter((t) => now - t < ONE_HOUR);
  bookingRateMap.set(email, [...times, now]);
}

// In-memory store for zero-config testing / fallback if Supabase is paused or unreachable
const inMemoryBookings: any[] = [];

function addMinutesToTime(hhmm: string, mins: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  const total = h * 60 + m + mins;
  const nh = Math.floor(total / 60);
  const nm = total % 60;
  return `${String(nh).padStart(2, "0")}:${String(nm).padStart(2, "0")}`;
}

function expandSlotsForDuration(startTime: string, durationMinutes: number): string[] {
  const blocks = Math.max(1, Math.ceil(durationMinutes / 30));
  const slots: string[] = [];
  for (let i = 0; i < blocks; i++) {
    slots.push(addMinutesToTime(startTime, i * 30));
  }
  return slots;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const barberId = searchParams.get("barber_id");
  const date = searchParams.get("date");
  const fetchAll = searchParams.get("all") === "true";

  const supabase = getSupabaseServerClient();

  // ── Admin-only: require secret header when fetching all bookings
  if (fetchAll || (!barberId && !date)) {
    const secret = request.headers.get("x-admin-secret");
    if (secret !== ADMIN_SECRET) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (supabase) {
      try {
        const { data, error } = await supabase
          .from("bookings")
          .select(`
            *,
            service:services(name, price),
            barber:barbers(name)
          `)
          .order("created_at", { ascending: false });

        if (!error && data) {
          return NextResponse.json({ bookings: data });
        }
        if (error && !isSupabaseUnavailableError(error)) {
          console.warn("[Booking API GET all] Supabase error:", error.message);
        }
      } catch (err) {
        console.warn("[Booking API GET all] Supabase unreachable, returning fallback store:", err);
      }
    }
    return NextResponse.json({ bookings: inMemoryBookings });
  }

  // Otherwise, slot checking for booking wizard
  if (!barberId || !date) {
    return NextResponse.json({ error: "barber_id and date are required" }, { status: 400 });
  }

  if (!VALID_BARBER_IDS.includes(barberId)) {
    return NextResponse.json({ error: "Invalid barber." }, { status: 400 });
  }

  if (!DATE_REGEX.test(date)) {
    return NextResponse.json({ error: "Invalid date format." }, { status: 400 });
  }

  if (supabase) {
    try {
      const [{ data, error }, { data: blockedData }] = await Promise.all([
        supabase
          .from("bookings")
          .select("time, status, service:services(duration)")
          .eq("barber_id", barberId)
          .eq("date", date)
          .neq("status", "cancelled"),
        supabase
          .from("blocked_slots")
          .select("time")
          .eq("barber_id", barberId)
          .eq("date", date),
      ]);

      if (!error) {
        const busySet = new Set<string>();
        for (const b of data || []) {
          const start = String(b.time).substring(0, 5);
          const dur = (b as any).service?.duration || 30;
          for (const slot of expandSlotsForDuration(start, dur)) {
            busySet.add(slot);
          }
        }
        for (const bl of blockedData || []) {
          busySet.add(String(bl.time).substring(0, 5));
        }
        return NextResponse.json({ busyTimes: Array.from(busySet) });
      }

      if (!isSupabaseUnavailableError(error)) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      console.warn("[Booking API GET slots] Supabase unreachable, using fallback store:", error.message);
    } catch (err) {
      console.warn("[Booking API GET slots] Supabase exception, using fallback store:", err);
    }
  }

  // Fallback to local memory store
  const busySet = new Set<string>();
  for (const b of inMemoryBookings) {
    if (b.barber_id === barberId && b.date === date && b.status !== "cancelled") {
      const start = String(b.time).substring(0, 5);
      const dur = b.totalDuration || b.service?.duration || 30;
      for (const slot of expandSlotsForDuration(start, dur)) {
        busySet.add(slot);
      }
    }
  }

  return NextResponse.json({ busyTimes: Array.from(busySet) });
}

export async function PATCH(request: Request) {
  try {
    // ── Auth guard: only admin can update booking status
    const secret = request.headers.get("x-admin-secret");
    if (secret !== ADMIN_SECRET) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id, status } = await request.json();
    if (!id || !status) {
      return NextResponse.json({ error: "id and status are required" }, { status: 400 });
    }

    if (!VALID_STATUSES.includes(status)) {
      return NextResponse.json({ error: "Invalid status value." }, { status: 400 });
    }

    const supabase = getSupabaseServerClient();
    if (supabase) {
      try {
        const { error } = await supabase.from("bookings").update({ status }).eq("id", id);
        if (error && !isSupabaseUnavailableError(error)) {
          return NextResponse.json({ error: error.message }, { status: 500 });
        }
      } catch (err) {
        console.warn("[Booking API PATCH] Supabase unreachable, updating fallback store:", err);
      }
    }

    const localItem = inMemoryBookings.find((b) => b.id === id);
    if (localItem) {
      localItem.status = status;
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();

    // ── 0. Honeypot anti-bot check
    if (typeof body.website === "string" && body.website.trim().length > 0) {
      return NextResponse.json({ error: "Invalid submission." }, { status: 400 });
    }

    const rawServiceIds: string[] = Array.isArray(body.service_ids)
      ? body.service_ids.map((id: unknown) => (typeof id === "string" ? id.trim() : "")).filter(Boolean)
      : [];
    const fallbackServiceId = typeof body.service_id === "string" ? body.service_id.trim() : "";
    const service_ids = rawServiceIds.length > 0 ? rawServiceIds : fallbackServiceId ? [fallbackServiceId] : [];
    const service_id = service_ids[0] || "";

    const barber_id = typeof body.barber_id === "string" ? body.barber_id.trim() : "";
    const customer_name = typeof body.customer_name === "string" ? body.customer_name.trim() : "";
    const customer_phone = typeof body.customer_phone === "string" ? body.customer_phone.trim() : "";
    const customer_email = typeof body.customer_email === "string" ? body.customer_email.trim().toLowerCase() : "";
    const date = typeof body.date === "string" ? body.date.trim() : "";
    const time = typeof body.time === "string" ? body.time.trim() : "";
    const notes = typeof body.notes === "string" ? body.notes : "";

    // ── 1. Required fields check
    if (
      !service_id ||
      !barber_id ||
      !customer_name ||
      !customer_phone ||
      !customer_email ||
      !date ||
      !time
    ) {
      return NextResponse.json(
        { error: "Please fill in all required booking fields (service, stylist, date, time, and contact info)." },
        { status: 400 }
      );
    }

    // ── 2. Field length & format validation
    if (customer_name.length < 2 || customer_name.length > 100) {
      return NextResponse.json({ error: "Please enter a valid name (2–100 characters)." }, { status: 400 });
    }

    const phoneDigits = customer_phone.replace(/\D/g, "");
    if (!PHONE_ALLOWED_CHARS.test(customer_phone) || phoneDigits.length < 7 || phoneDigits.length > 15) {
      return NextResponse.json({ error: "Please enter a valid phone number (7–15 digits)." }, { status: 400 });
    }

    if (!EMAIL_REGEX.test(customer_email) || customer_email.length > 254) {
      return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
    }

    // ── 3. Sanitize notes (strip HTML tags, limit length)
    const sanitizedNotes = notes.replace(/<[^>]*>/g, "").trim().slice(0, 500);

    // ── 4. Validate barber_id and service_ids against known catalog
    const barber = INITIAL_BARBERS.find((b) => b.id === barber_id);
    if (!barber) {
      return NextResponse.json({ error: "Invalid stylist selected." }, { status: 400 });
    }

    const selectedServices = service_ids
      .map((id) => INITIAL_SERVICES.find((s) => s.id === id))
      .filter((s): s is NonNullable<typeof s> => Boolean(s));

    if (selectedServices.length !== service_ids.length || selectedServices.length === 0) {
      return NextResponse.json({ error: "Invalid service selected." }, { status: 400 });
    }

    if (selectedServices.some((s) => s.category === "combo_memberships")) {
      return NextResponse.json(
        { error: "Annual Memberships & Passes cannot be booked as time slots. Please inquire via WhatsApp." },
        { status: 400 }
      );
    }

    // Validate stylist & service gender compatibility
    const hasMenOnly = selectedServices.some((s) => s.gender === "men");
    const hasWomenOnly = selectedServices.some((s) => s.gender === "women");
    if (
      (hasMenOnly && barber.clientType === "women") ||
      (hasWomenOnly && barber.clientType === "men")
    ) {
      return NextResponse.json(
        { error: `${barber.name} is not available for the selected service gender.` },
        { status: 400 }
      );
    }

    const service = selectedServices[0];
    const totalDuration = selectedServices.reduce((sum, s) => sum + (s.duration || 30), 0);
    const totalPrice = selectedServices.reduce((sum, s) => sum + s.price, 0);
    const combinedServiceName = selectedServices.map((s) => s.name).join(" + ");

    // ── 5. Date format & IST past-date check
    if (!DATE_REGEX.test(date)) {
      return NextResponse.json({ error: "Please select a valid date." }, { status: 400 });
    }

    const todayStr = getTodayISTDateString();
    if (date < todayStr) {
      return NextResponse.json({ error: "Cannot book appointments in the past." }, { status: 400 });
    }

    // ── 6. Validate time is within working hours (9:00 AM – 9:00 PM)
    const timeMatch = TIME_REGEX.exec(time);
    if (!timeMatch) {
      return NextResponse.json({ error: "Please select a valid time slot." }, { status: 400 });
    }
    const hour = parseInt(timeMatch[1], 10);
    const minute = parseInt(timeMatch[2], 10);
    const startMins = hour * 60 + minute;
    if (isNaN(hour) || hour < OPEN_HOUR || startMins + totalDuration > CLOSE_HOUR * 60) {
      return NextResponse.json(
        { error: "Selected time and duration exceed working hours (9:00 AM – 9:00 PM)." },
        { status: 400 }
      );
    }

    const normalizedTimeShort = `${timeMatch[1]}:${timeMatch[2]}`;
    const normalizedTimeDB = `${normalizedTimeShort}:00`;
    const neededSlots = expandSlotsForDuration(normalizedTimeShort, totalDuration);
    const neededSlotsDB = neededSlots.map((s) => `${s}:00`);

    // ── 7. Rate limiting: max 10 bookings per email per hour
    if (isRateLimited(customer_email)) {
      return NextResponse.json(
        { error: "Too many booking attempts. Please wait an hour and try again." },
        { status: 429 }
      );
    }

    const combinedNotes =
      selectedServices.length > 1
        ? `[Services: ${combinedServiceName}] ${sanitizedNotes}`.trim().slice(0, 500)
        : sanitizedNotes;

    const newBooking = {
      id: "bk-" + Date.now().toString(36) + Math.random().toString(36).substring(2, 7),
      service_id,
      barber_id,
      customer_name,
      customer_phone,
      customer_email,
      date,
      time: normalizedTimeDB,
      status: "confirmed",
      notes: combinedNotes,
      totalDuration,
      created_at: new Date().toISOString(),
      service: { ...service, name: combinedServiceName, price: totalPrice, duration: totalDuration },
      barber,
    };

    const supabase = getSupabaseServerClient();
    let savedToSupabase = false;

    if (supabase) {
      try {
        // Check if any slot across the full duration is already booked or blocked
        const [{ data: existingBookings, error: checkError }, { data: blockedSlots }] = await Promise.all([
          supabase
            .from("bookings")
            .select("time, service:services(duration)")
            .eq("barber_id", barber_id)
            .eq("date", date)
            .neq("status", "cancelled"),
          supabase
            .from("blocked_slots")
            .select("time")
            .eq("barber_id", barber_id)
            .eq("date", date)
            .in("time", neededSlotsDB),
        ]);

        const occupiedSet = new Set<string>();
        for (const b of existingBookings || []) {
          const bStart = String(b.time).substring(0, 5);
          const bDur = (b as any).service?.duration || 30;
          for (const s of expandSlotsForDuration(bStart, bDur)) {
            occupiedSet.add(s);
          }
        }
        const hasOverlap =
          neededSlots.some((s) => occupiedSet.has(s)) ||
          (blockedSlots && blockedSlots.length > 0);

        if (checkError) {
          if (!isSupabaseUnavailableError(checkError)) {
            return NextResponse.json({ error: checkError.message }, { status: 500 });
          }
          console.warn(
            "[Booking API POST] Supabase unreachable during slot check, falling back:",
            checkError.message
          );
        } else {
          if (hasOverlap) {
            return NextResponse.json(
              { error: "This time slot overlaps with an existing booking or blocked hour. Please choose another slot." },
              { status: 409 }
            );
          }

          // Ensure service and barber rows exist in Supabase to prevent foreign key errors
          if (hasServiceRoleKey) {
            await supabase.from("services").upsert(
              {
                id: service.id,
                name: service.name,
                category: service.category,
                category_label: service.categoryLabel,
                price: service.price,
                duration: service.duration,
                description: service.description || "",
                popular: Boolean(service.popular),
                gender: service.gender,
              },
              { onConflict: "id" }
            );

            const { error: barberUpsertError } = await supabase.from("barbers").upsert(
              {
                id: barber.id,
                name: barber.name,
                client_type: barber.clientType,
                image: barber.image,
                available_days: barber.availableDays,
              },
              { onConflict: "id" }
            );

            // Fallback if older Supabase DB still has CHECK (client_type IN ('men', 'unisex'))
            if (barberUpsertError && barber.clientType === "women") {
              await supabase.from("barbers").upsert(
                {
                  id: barber.id,
                  name: barber.name,
                  client_type: "unisex",
                  image: barber.image,
                  available_days: barber.availableDays,
                },
                { onConflict: "id" }
              );
            }
          }

          const { data, error } = await supabase
            .from("bookings")
            .insert([
              {
                service_id,
                barber_id,
                customer_name,
                customer_phone,
                customer_email,
                date,
                time: normalizedTimeDB,
                status: "confirmed",
                notes: combinedNotes,
              },
            ])
            .select()
            .single();

          if (error) {
            if (error.code === "23505") {
              return NextResponse.json(
                { error: "This time slot was just booked by another client. Please choose another slot." },
                { status: 409 }
              );
            }
            if (error.code === "23503") {
              return NextResponse.json(
                {
                  error:
                    "Database catalog is out of sync for this service or stylist. Please run the latest supabase/seed.sql or set SUPABASE_SERVICE_ROLE_KEY.",
                },
                { status: 500 }
              );
            }
            if (!isSupabaseUnavailableError(error)) {
              return NextResponse.json({ error: error.message }, { status: 500 });
            }
            console.warn(
              "[Booking API POST] Supabase unreachable during insert, falling back:",
              error.message
            );
          } else if (data) {
            savedToSupabase = true;
            recordBookingAttempt(customer_email);

            await sendBookingConfirmationEmail({
              customerName: customer_name,
              customerEmail: customer_email,
              customerPhone: customer_phone,
              serviceName: combinedServiceName,
              barberName: barber.name,
              date,
              time: normalizedTimeShort,
              price: totalPrice,
            });

            return NextResponse.json({ success: true, booking: data });
          }
        }
      } catch (err: any) {
        if (!isSupabaseUnavailableError(err)) {
          throw err;
        }
        console.warn("[Booking API POST] Supabase network failure, using fallback store:", err?.message || err);
      }
    }

    if (!savedToSupabase) {
      // In-Memory Fallback Check (full duration overlap)
      const memOccupied = new Set<string>();
      for (const b of inMemoryBookings) {
        if (b.barber_id === barber_id && b.date === date && b.status !== "cancelled") {
          const bStart = String(b.time).substring(0, 5);
          const bDur = b.totalDuration || b.service?.duration || 30;
          for (const s of expandSlotsForDuration(bStart, bDur)) {
            memOccupied.add(s);
          }
        }
      }
      const exists = neededSlots.some((s) => memOccupied.has(s));

      if (exists) {
        return NextResponse.json(
          { error: "This time slot is already reserved. Please select another slot." },
          { status: 409 }
        );
      }

      inMemoryBookings.unshift(newBooking);
      recordBookingAttempt(customer_email);

      await sendBookingConfirmationEmail({
        customerName: customer_name,
        customerEmail: customer_email,
        customerPhone: customer_phone,
        serviceName: combinedServiceName,
        barberName: barber.name,
        date,
        time: normalizedTimeShort,
        price: totalPrice,
      });

      return NextResponse.json({ success: true, booking: newBooking });
    }
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to process booking." }, { status: 500 });
  }
}
