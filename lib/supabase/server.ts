import { createServerClient } from '@supabase/ssr';
import { createClient as createServiceRoleClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { AUTH_ENABLED } from '@/lib/devConfig';

export function createClient() {
  // DEV MODE: use the service role key so every query bypasses Row Level Security,
  // meaning all data is visible/editable without a real login session.
  if (!AUTH_ENABLED) {
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!serviceKey) {
      // IMPORTANT: do NOT silently fall back to the session-based client here.
      // Without a real login session, that client runs as anonymous, and every
      // insert/update will be silently rejected by Row Level Security — while
      // getProfile() below still pretends you're logged in as admin. That mismatch
      // is exactly what causes "tombol simpan tidak berfungsi" across every menu.
      // Failing loudly here makes the real cause immediately visible instead.
      throw new Error(
        'SUPABASE_SERVICE_ROLE_KEY belum diset di .env.local. Ini WAJIB diisi selama ' +
        'AUTH_ENABLED = false (mode development tanpa login) di lib/devConfig.ts, ' +
        'kalau tidak semua simpan data (reservasi, check-in, folio, dll) akan gagal ' +
        'diam-diam. Ambil dari Supabase: Settings -> API -> "service_role" key.'
      );
    }
    return createServiceRoleClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false }
    });
  }

  const cookieStore = cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return cookieStore.get(name)?.value;
        },
        set(name: string, value: string, options: any) {
          try {
            cookieStore.set({ name, value, ...options });
          } catch {
            // called from a Server Component — safe to ignore with middleware refresh
          }
        },
        remove(name: string, options: any) {
          try {
            cookieStore.set({ name, value: '', ...options });
          } catch {}
        }
      }
    }
  );
}

export async function getProfile() {
  // DEV MODE: synthetic admin profile so every page/menu renders fully without logging in.
  if (!AUTH_ENABLED) {
    return {
      id: 'dev-admin',
      full_name: 'Developer (Dev Mode)',
      role: 'admin',
      department: null,
      property_id: null
    };
  }

  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  // NOTE (perf fix): properties(name, logo_url) is embedded here in the SAME query
  // via the profiles -> properties foreign key, instead of Sidebar fetching it
  // separately on the client. Previously Sidebar did 3 sequential round-trips
  // (auth.getUser -> profiles -> properties) on EVERY single page navigation,
  // duplicating work already done here server-side. That was the main cause of
  // "menu lambat terbuka" across the whole app. See CHANGELOG "V.20 - Perf fix".
  const { data: profile } = await supabase
    .from('profiles')
    .select('*, properties(name, logo_url)')
    .eq('id', user.id)
    .single();
  return profile;
}
