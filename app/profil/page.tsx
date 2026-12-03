import Link from 'next/link';
import { getProfile } from '@/lib/supabase/server';
import MobileShell from '@/components/MobileShell';
import LogoutButton from '@/components/LogoutButton';
import { APP_VERSION } from '@/lib/version';

const ROLE_LABEL: Record<string, string> = {
  admin: 'Administrator', front_office: 'Front Office', fnb: 'F&B', housekeeping: 'Housekeeping', finance: 'Finance'
};

export default async function ProfilPage() {
  const profile: any = await getProfile();
  const property = profile?.properties ?? null;

  return (
    <MobileShell>
      <div className="px-5 pt-8">
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-20 h-20 rounded-full bg-ink text-white flex items-center justify-center text-3xl font-display">
            {(profile?.full_name ?? '?').slice(0, 1).toUpperCase()}
          </div>
          <div className="font-display text-xl text-ink mt-3">{profile?.full_name ?? 'Pengguna'}</div>
          <div className="text-sm text-slate">{ROLE_LABEL[profile?.role] ?? profile?.role}</div>
        </div>

        <div className="bg-white border border-line rounded-2xl divide-y divide-line mb-5">
          <div className="px-4 py-3 flex justify-between text-sm"><span className="text-slate">Properti</span><span className="text-ink font-medium">{property?.name ?? '—'}</span></div>
          <div className="px-4 py-3 flex justify-between text-sm"><span className="text-slate">Departemen</span><span className="text-ink font-medium">{profile?.department ?? '—'}</span></div>
          <div className="px-4 py-3 flex justify-between text-sm"><span className="text-slate">Versi aplikasi</span><span className="text-ink font-medium">{APP_VERSION}</span></div>
        </div>

        <Link href="/dashboard" className="block text-center bg-white border border-line rounded-xl py-3 text-sm font-semibold text-ink mb-3">
          Buka Dashboard Lengkap (tampilan desktop)
        </Link>
        <LogoutButton />
      </div>
    </MobileShell>
  );
}
