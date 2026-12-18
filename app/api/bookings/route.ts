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
      const { data, error } = await supabase
        .from("bookings")
        .select("time, status")
        .eq("barber_id", barberId)
        .eq("date", date)
        .neq("status", "cancelled");

      if (!error) {
        const busyTimes = (data || []).map((b) => String(b.time).substring(0, 5));
        return NextResponse.json({ busyTimes });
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
  const busyTimes = inMemoryBookings
    .filter((b) => b.barber_id === barberId && b.date === date && b.status !== "cancelled")
    .map((b) => String(b.time).substring(0, 5));

  return NextResponse.json({ busyTimes });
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

    const service_id = typeof body.service_id === "string" ? body.service_id.trim() : "";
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

    // ── 4. Validate barber_id and service_id against known catalog
    const barber = INITIAL_BARBERS.find((b) => b.id === barber_id);
    if (!barber) {
      return NextResponse.json({ error: "Invalid stylist selected." }, { status: 400 });
    }

    const service = INITIAL_SERVICES.find((s) => s.id === service_id);
    if (!service) {
      return NextResponse.json({ error: "Invalid service selected." }, { status: 400 });
    }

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
    if (isNaN(hour) || hour < OPEN_HOUR || hour >= CLOSE_HOUR) {
      return NextResponse.json(
        { error: "Please select a time within working hours (9:00 AM – 9:00 PM)." },
        { status: 400 }
      );
    }

    const normalizedTimeShort = `${timeMatch[1]}:${timeMatch[2]}`;
    const normalizedTimeDB = `${normalizedTimeShort}:00`;

    // ── 7. Rate limiting: max 10 bookings per email per hour
    if (isRateLimited(customer_email)) {
      return NextResponse.json(
        { error: "Too many booking attempts. Please wait an hour and try again." },
        { status: 429 }
      );
    }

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
      notes: sanitizedNotes,
      created_at: new Date().toISOString(),
      service,
      barber,
    };

    const supabase = getSupabaseServerClient();
    let savedToSupabase = false;

    if (supabase) {
      try {
        // Check if slot is already booked
        const { data: existing, error: checkError } = await supabase
          .from("bookings")
          .select("id")
          .eq("barber_id", barber_id)
          .eq("date", date)
          .eq("time", normalizedTimeDB)
          .neq("status", "cancelled")
          .maybeSingle();

        if (checkError) {
          if (!isSupabaseUnavailableError(checkError)) {
            return NextResponse.json({ error: checkError.message }, { status: 500 });
          }
          console.warn(
            "[Booking API POST] Supabase unreachable during slot check, falling back:",
            checkError.message
          );
        } else {
          if (existing) {
            return NextResponse.json(
              { error: "This time slot was just booked by another client. Please choose another slot." },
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
                notes: sanitizedNotes,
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
              serviceName: service.name,
              barberName: barber.name,
              date,
              time: normalizedTimeShort,
              price: service.price,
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
      // In-Memory Fallback Check
      const exists = inMemoryBookings.some(
        (b) =>
          b.barber_id === barber_id &&
          b.date === date &&
          String(b.time).substring(0, 5) === normalizedTimeShort &&
          b.status !== "cancelled"
      );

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
        serviceName: service.name,
        barberName: barber.name,
        date,
        time: normalizedTimeShort,
        price: service.price,
      });

      return NextResponse.json({ success: true, booking: newBooking });
    }
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to process booking." }, { status: 500 });
  }
}
