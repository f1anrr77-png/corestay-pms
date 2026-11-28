import { createClient } from '@supabase/supabase-js';

// Used only by trusted server-to-server endpoints (e.g. OTA webhooks) where there is
// no user session to authenticate with. Access is instead gated by validating the
// channel's webhook_secret inside the route handler before any query runs.
// Requires SUPABASE_SERVICE_ROLE_KEY in .env.local / Vercel environment variables.
export function createServiceRoleClient() {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY belum diset — wajib untuk webhook OTA berfungsi.');
  }
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
}
