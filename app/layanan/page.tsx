import Link from 'next/link';
import { getProfile } from '@/lib/supabase/server';
import MobileShell from '@/components/MobileShell';
import { servicesForRole } from '@/lib/services';

export default async function LayananPage() {
  const profile = await getProfile();
  const list = servicesForRole(profile?.role ?? 'front_office');
  const groups = Array.from(new Set(list.map((s) => s.group)));

  return (
    <MobileShell>
      <div className="px-5 pt-6">
        <h1 className="font-display text-2xl text-ink mb-5">Semua Layanan</h1>
        {groups.map((g) => (
          <section key={g} className="mb-6">
            <h2 className="text-xs font-semibold tracking-widest uppercase text-slate mb-3">{g}</h2>
            <div className="grid grid-cols-4 gap-x-2 gap-y-5">
              {list.filter((s) => s.group === g).map((s) => (
                <Link key={s.href} href={s.href} className="flex flex-col items-center text-center">
                  <span className={`w-[68px] h-[68px] rounded-2xl ${s.tint} flex items-center justify-center text-3xl`}>{s.icon}</span>
                  <span className="text-[13px] leading-tight text-ink mt-2">{s.label}</span>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </MobileShell>
  );
}
