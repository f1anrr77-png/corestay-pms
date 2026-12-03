// CATATAN: nama folder `lib/supabase` dipertahankan supaya ~86 file yang meng-import
// '@/lib/supabase/server' tidak perlu diubah. Isinya SUDAH TIDAK memakai Supabase:
// query langsung ke Postgres (Neon) lewat lib/db, login memakai lib/auth.
import { cookies } from 'next/headers';
import { AUTH_ENABLED } from '@/lib/devConfig';
import { QueryBuilder } from '@/lib/db/builder';
import { getPool } from '@/lib/db/pool';
import { SESSION_COOKIE, verifySession } from '@/lib/auth/token';

export function createDbClient(opts: { withSession: boolean }) {
  return {
    from(table: string) {
      return new QueryBuilder(table);
    },
    auth: {
      async getUser() {
        if (!opts.withSession || !AUTH_ENABLED) return { data: { user: null as null | { id: string; email: string } }, error: null };
        const token = cookies().get(SESSION_COOKIE)?.value;
        const user = token ? await verifySession(token) : null;
        return { data: { user }, error: null };
      }
    }
  };
}

export function createClient() {
  return createDbClient({ withSession: true });
}

export async function getProfile() {
  // DEV MODE: profil admin sintetis supaya semua menu tampil tanpa login.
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
  // properties(name, logo_url) di-embed di query yang sama (profiles -> properties)
  // supaya Sidebar tidak perlu query tambahan tiap pindah halaman.
  const { data: profile } = await supabase
    .from('profiles')
    .select('*, properties(name, logo_url)')
    .eq('id', user.id)
    .single();
  return profile;
}

// dipakai bersama oleh script/route yang butuh pool langsung
export { getPool };
