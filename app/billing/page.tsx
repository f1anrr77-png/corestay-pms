import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import Link from 'next/link';

export default async function BillingIndexPage() {
  const profile = await getProfile();
  const supabase = createClient();

  const { data: reservations } = await supabase
    .from('reservations')
    .select('id, check_in_date, check_out_date, guests(full_name), rooms(room_number)')
    .eq('status', 'checked_in')
    .order('check_in_date');

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8">
        <h1 className="font-display text-2xl text-ink mb-1">Billing / Folio</h1>
        <p className="text-slate text-sm mb-6">Tamu yang sedang menginap (in-house)</p>

        <div className="bg-white rounded-lg border border-line divide-y divide-line">
          {reservations?.map((r: any) => (
            <Link key={r.id} href={`/billing/${r.id}`} className="flex items-center justify-between px-4 py-3 hover:bg-mist">
              <div>
                <div className="font-medium text-ink">{r.guests?.full_name}</div>
                <div className="text-xs text-slate">Kamar {r.rooms?.room_number} · {r.check_in_date} – {r.check_out_date}</div>
              </div>
              <span className="text-xs font-semibold text-ink">Buka Folio →</span>
            </Link>
          ))}
          {(!reservations || reservations.length === 0) && (
            <div className="px-4 py-8 text-center text-sm text-slate">Tidak ada tamu in-house saat ini.</div>
          )}
        </div>
      </main>
    </div>
  );
}
