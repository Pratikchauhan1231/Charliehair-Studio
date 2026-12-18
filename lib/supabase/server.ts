import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

export const isSupabaseServerConfigured = Boolean(
  supabaseUrl &&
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
