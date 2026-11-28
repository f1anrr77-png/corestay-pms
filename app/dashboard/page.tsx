import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import RoomStatusBoard from '@/components/RoomStatusBoard';
import Link from 'next/link';

function fmt(n: number) {
  return Math.round(n).toLocaleString('id-ID');
}

export default async function DashboardPage() {
  const profile = await getProfile();
  const supabase = createClient();
  const today = new Date().toISOString().slice(0, 10);

  // ---- Revenue Summary (today), grouped by category ----
  const { data: revenueRows } = await supabase
    .from('folio_items')
    .select('amount, revenue_accounts(category, name)')
    .eq('transaction_date', today);

  const revenueByCategory: Record<string, number> = {};
  for (const r of revenueRows ?? []) {
    const cat = (r as any).revenue_accounts?.category ?? 'other';
    revenueByCategory[cat] = (revenueByCategory[cat] || 0) + Number(r.amount);
  }
  const totalRevenueToday = Object.values(revenueByCategory).reduce((a, b) => a + b, 0);

  const categoryLabel: Record<string, string> = {
    room: '🛏️ Room Revenue',
    food: '🍽️ Food',
    beverage: '🥤 Beverage',
    fb_sundry: '🧾 F&B Sundry',
    other_sundry: '🧺 Other Sundry'
  };

  // ---- Daily Statistics ----
  const { data: statsToday } = await supabase.from('night_audit_stats').select('*').eq('stat_date', today).maybeSingle();

  const [
    { count: totalRooms },
    { count: roomsOccupied },
    { count: vacantClean },
    { count: vacantDirty },
    { count: arrivalsToday },
    { count: departuresToday }
  ] = await Promise.all([
    supabase.from('rooms').select('*', { count: 'exact', head: true }),
    supabase.from('rooms').select('*', { count: 'exact', head: true }).eq('status', 'occupied'),
    supabase.from('rooms').select('*', { count: 'exact', head: true }).eq('status', 'vacant_clean'),
    supabase.from('rooms').select('*', { count: 'exact', head: true }).eq('status', 'vacant_dirty'),
    supabase.from('reservations').select('*', { count: 'exact', head: true }).eq('check_in_date', today).eq('status', 'booked'),
    supabase.from('reservations').select('*', { count: 'exact', head: true }).eq('check_out_date', today).eq('status', 'checked_in')
  ]);

  const occupancyRate = totalRooms ? ((roomsOccupied ?? 0) / totalRooms) * 100 : 0;

  const statCards = [
    { label: 'Kamar Terisi', value: `${roomsOccupied ?? 0} / ${totalRooms ?? 0}`, icon: '🛌' },
    { label: 'Occupancy Rate', value: `${occupancyRate.toFixed(1)}%`, icon: '📈' },
    { label: 'Vacant Clean', value: vacantClean ?? 0, icon: '✅' },
    { label: 'Vacant Dirty', value: vacantDirty ?? 0, icon: '🧹' },
    { label: 'Check-in Hari Ini', value: arrivalsToday ?? 0, icon: '📥' },
    { label: 'Check-out Hari Ini', value: departuresToday ?? 0, icon: '📤' }
  ];

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 bg-gradient-to-b from-mist to-white min-h-screen">
        <div className="flex items-center justify-between mb-1">
          <h1 className="font-display text-2xl text-ink">🏨 Dashboard</h1>
          <div className="flex gap-2">
            <Link href="/reservations/new" className="bg-ink text-white text-sm px-4 py-2 rounded font-semibold">
              + Booking Baru
            </Link>
            <Link href="/reports/night-audit" className="bg-white border border-line text-ink text-sm px-4 py-2 rounded font-semibold">
              Night Audit
            </Link>
          </div>
        </div>
        <p className="text-slate text-sm mb-5">Ringkasan operasional hari ini — {today}</p>

        {/* ROOM STATUS — tampilan utama */}
        <section className="mb-8">
          <h2 className="font-semibold text-ink text-sm uppercase tracking-wide mb-3">🗺️ Room Status</h2>
          <RoomStatusBoard compact />
        </section>

        {/* REVENUE SUMMARY + DAILY STATISTICS */}
        <div className="grid grid-cols-2 gap-6">
          <section className="bg-white rounded-lg border border-line p-5">
            <h2 className="font-semibold text-ink text-sm uppercase tracking-wide mb-3">💰 Summary Revenue Hari Ini</h2>
            <table className="w-full text-sm">
              <tbody>
                {Object.entries(categoryLabel).map(([key, label]) => (
                  <tr key={key} className="border-b border-line">
                    <td className="py-1.5">{label}</td>
                    <td className="py-1.5 text-right">{revenueByCategory[key] ? `Rp ${fmt(revenueByCategory[key])}` : '—'}</td>
                  </tr>
                ))}
                <tr className="font-bold border-t-2 border-ink">
                  <td className="py-2">Total Revenue</td>
                  <td className="py-2 text-right">Rp {fmt(totalRevenueToday)}</td>
                </tr>
              </tbody>
            </table>
          </section>

          <section className="bg-white rounded-lg border border-line p-5">
            <h2 className="font-semibold text-ink text-sm uppercase tracking-wide mb-3">📊 Statistik Harian</h2>
            <div className="grid grid-cols-2 gap-3">
              {statCards.map((c) => (
                <div key={c.label} className="bg-mist rounded-lg p-3">
                  <div className="text-xl">{c.icon}</div>
                  <div className="text-lg font-semibold text-ink">{c.value}</div>
                  <div className="text-[11px] text-slate">{c.label}</div>
                </div>
              ))}
            </div>
            {!statsToday && (
              <p className="text-[11px] text-slate mt-3">
                Statistik Night Audit untuk hari ini belum dikonfirmasi.{' '}
                <Link href="/reports/night-audit" className="underline font-semibold">Isi sekarang →</Link>
              </p>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
