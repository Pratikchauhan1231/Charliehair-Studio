import { createClient } from "@supabase/supabase-js";

function cleanEnvValue(val: string | undefined): string {
  if (!val) return "";
  return val.trim().replace(/^['"]|['"]$/g, "").trim();
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

const supabaseUrl = cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL);
const supabaseAnonKey = cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
const supabaseServiceRoleKey = cleanEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY);

export const isSupabaseServerConfigured = Boolean(
  supabaseUrl &&
    isValidHttpUrl(supabaseUrl) &&
    (supabaseServiceRoleKey || supabaseAnonKey) &&
    !supabaseUrl.includes("placeholder") &&
    !supabaseUrl.includes("your-project")
);

export const hasServiceRoleKey = Boolean(
  supabaseServiceRoleKey && !supabaseServiceRoleKey.includes("your-supabase")
);

export function getSupabaseServerClient() {
  if (!isSupabaseServerConfigured) {
    return null;
  }

  const keyToUse = hasServiceRoleKey ? supabaseServiceRoleKey : supabaseAnonKey;
  return createClient(supabaseUrl, keyToUse, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

/**
 * Returns true if the Supabase error is due to a paused/unreachable project,
 * invalid credentials/DNS, or uninitialized schema — allowing graceful fallback.
 */
export function isSupabaseUnavailableError(err: any): boolean {
  if (!err) return false;
  const msg = String(err.message || err).toLowerCase();
  const code = String(err.code || "");
  return (
    msg.includes("fetch failed") ||
    msg.includes("enotfound") ||
    msg.includes("econnrefused") ||
    msg.includes("etimedout") ||
    msg.includes("network") ||
    msg.includes("invalid url") ||
    code === "42P01" || // undefined_table
    code === "PGRST205" // PostgREST table not found in schema cache
  );
}
