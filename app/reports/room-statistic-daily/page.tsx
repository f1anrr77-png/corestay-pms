import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';

function rp(n: any) { return `Rp ${Math.round(Number(n ?? 0)).toLocaleString('id-ID')}`; }

export default async function RoomStatisticDailyPage({ searchParams }: { searchParams: { date?: string } }) {
  const profile = await getProfile();
  const supabase = createClient();
  const date = searchParams?.date || new Date().toISOString().slice(0, 10);

  const { count: totalRooms } = await supabase.from('rooms').select('id', { count: 'exact', head: true });
  const { count: oooRooms } = await supabase.from('rooms').select('id', { count: 'exact', head: true }).eq('status', 'ooo');

  const { data: staying } = await supabase
    .from('reservations')
    .select('room_rate, adults, children, status')
    .in('status', ['checked_in', 'checked_out'])
    .lte('check_in_date', date)
    .gt('check_out_date', date);

  const roomsSold = staying?.length ?? 0;
  const availableRooms = (totalRooms ?? 0) - (oooRooms ?? 0);
  const occupancyPct = availableRooms > 0 ? (roomsSold / availableRooms) * 100 : 0;
  const totalGuests = (staying ?? []).reduce((s, r) => s + Number(r.adults) + Number(r.children), 0);
  const roomRevenue = (staying ?? []).reduce((s, r) => s + Number(r.room_rate), 0);
  const adr = roomsSold > 0 ? roomRevenue / roomsSold : 0;
  const doubleOccRooms = (staying ?? []).filter((r) => Number(r.adults) + Number(r.children) >= 2).length;
  const doubleOccPct = roomsSold > 0 ? (doubleOccRooms / roomsSold) * 100 : 0;

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-3xl">
        <h1 className="font-display text-2xl text-ink mb-1">📊 Room Statistic Report</h1>
        <p className="text-slate text-sm mb-6">Statistik okupansi harian (versi harian — untuk bulanan lihat Monthly Room Statistic)</p>

        <form method="get" className="flex gap-2 mb-6">
          <input type="date" name="date" defaultValue={date} className="border border-line rounded px-3 py-2 text-sm" />
          <button className="bg-ink text-white text-sm px-4 py-2 rounded font-semibold">Tampilkan</button>
        </form>

        <div className="grid grid-cols-3 gap-4 mb-4">
          <div className="bg-white rounded-lg border border-line p-4 text-center">
            <div className="text-xs text-slate mb-1">Total Kamar</div>
            <div className="font-display text-xl text-ink">{totalRooms}</div>
          </div>
          <div className="bg-white rounded-lg border border-line p-4 text-center">
            <div className="text-xs text-slate mb-1">Out of Order</div>
            <div className="font-display text-xl text-ink">{oooRooms}</div>
          </div>
          <div className="bg-white rounded-lg border border-line p-4 text-center">
            <div className="text-xs text-slate mb-1">Kamar Terjual</div>
            <div className="font-display text-xl text-ink">{roomsSold}</div>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-4">
          <div className="bg-white rounded-lg border border-line p-4 text-center">
            <div className="text-xs text-slate mb-1">Occupancy</div>
            <div className="font-display text-xl text-brass">{occupancyPct.toFixed(1)}%</div>
          </div>
          <div className="bg-white rounded-lg border border-line p-4 text-center">
            <div className="text-xs text-slate mb-1">ADR</div>
            <div className="font-display text-xl text-ink">{rp(adr)}</div>
          </div>
          <div className="bg-white rounded-lg border border-line p-4 text-center">
            <div className="text-xs text-slate mb-1">Double Occupancy</div>
            <div className="font-display text-xl text-ink">{doubleOccPct.toFixed(1)}%</div>
          </div>
        </div>
        <p className="text-xs text-slate mt-4">Total tamu menginap hari ini: {totalGuests} orang.</p>
      </main>
    </div>
  );
}
