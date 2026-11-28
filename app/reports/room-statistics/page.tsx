import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';

function monthRange(year: number, month: number) {
  const start = `${year}-${String(month).padStart(2, '0')}-01`;
  const daysInMonth = new Date(year, month, 0).getDate();
  const end = new Date(year, month, 0).toISOString().slice(0, 10);
  return { start, end, daysInMonth };
}

export default async function MonthlyRoomStatisticPage({ searchParams }: { searchParams: { year?: string; month?: string } }) {
  const profile = await getProfile();
  const supabase = createClient();

  const now = new Date();
  const year = Number(searchParams?.year) || now.getFullYear();
  const month = Number(searchParams?.month) || now.getMonth() + 1;
  const { start, end, daysInMonth } = monthRange(year, month);

  const { count: totalRooms } = await supabase.from('rooms').select('id', { count: 'exact', head: true });
  const roomNights = (totalRooms ?? 0) * daysInMonth;

  // Semua reservasi yang overlap bulan ini (booked/checked_in/checked_out — yang
  // penting pernah menginap di bulan tsb, bukan yang dibatalkan/no-show)
  const { data: reservations } = await supabase
    .from('reservations')
    .select('check_in_date, check_out_date, room_rate, status, rooms(room_types(name))')
    .in('status', ['checked_in', 'checked_out'])
    .lt('check_in_date', end)
    .gt('check_out_date', start);

  let occupiedRoomNights = 0;
  let totalRoomRevenue = 0;
  const byRoomType: Record<string, { nights: number; revenue: number }> = {};

  for (const r of reservations ?? []) {
    const ci = r.check_in_date < start ? start : r.check_in_date;
    const co = r.check_out_date > end ? end : r.check_out_date;
    const nights = Math.max(0, (new Date(co).getTime() - new Date(ci).getTime()) / 86400000);
    const revenue = nights * Number(r.room_rate);
    occupiedRoomNights += nights;
    totalRoomRevenue += revenue;
    const typeName = (r as any).rooms?.room_types?.name ?? 'Lainnya';
    if (!byRoomType[typeName]) byRoomType[typeName] = { nights: 0, revenue: 0 };
    byRoomType[typeName].nights += nights;
    byRoomType[typeName].revenue += revenue;
  }

  const occupancyRate = roomNights > 0 ? (occupiedRoomNights / roomNights) * 100 : 0;
  const adr = occupiedRoomNights > 0 ? totalRoomRevenue / occupiedRoomNights : 0; // Average Daily Rate
  const revpar = roomNights > 0 ? totalRoomRevenue / roomNights : 0; // Revenue per Available Room

  const monthNames = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-4xl">
        <h1 className="font-display text-2xl text-ink mb-1">📈 Monthly Room Statistic</h1>
        <p className="text-slate text-sm mb-6">Statistik okupansi &amp; revenue kamar bulanan — standar KPI hotel (Occupancy, ADR, RevPAR)</p>

        <form method="get" className="flex gap-2 mb-6">
          <select name="month" defaultValue={month} className="border border-line rounded px-3 py-2 text-sm">
            {monthNames.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
          </select>
          <input type="number" name="year" defaultValue={year} className="border border-line rounded px-3 py-2 text-sm w-24" />
          <button className="bg-ink text-white text-sm px-4 py-2 rounded font-semibold">Tampilkan</button>
        </form>

        <div className="grid grid-cols-4 gap-4 mb-6">
          <div className="bg-white rounded-lg border border-line p-4 text-center">
            <div className="text-xs text-slate mb-1">Occupancy Rate</div>
            <div className="font-display text-2xl text-brass">{occupancyRate.toFixed(1)}%</div>
          </div>
          <div className="bg-white rounded-lg border border-line p-4 text-center">
            <div className="text-xs text-slate mb-1">ADR (Avg Daily Rate)</div>
            <div className="font-display text-2xl text-ink">{Math.round(adr).toLocaleString('id-ID')}</div>
          </div>
          <div className="bg-white rounded-lg border border-line p-4 text-center">
            <div className="text-xs text-slate mb-1">RevPAR</div>
            <div className="font-display text-2xl text-ink">{Math.round(revpar).toLocaleString('id-ID')}</div>
          </div>
          <div className="bg-white rounded-lg border border-line p-4 text-center">
            <div className="text-xs text-slate mb-1">Room Nights Terjual</div>
            <div className="font-display text-2xl text-ink">{occupiedRoomNights}</div>
          </div>
        </div>

        <div className="bg-white rounded-lg border border-line overflow-hidden">
          <div className="px-4 py-3 font-semibold text-sm text-ink bg-mist">Breakdown per Tipe Kamar</div>
          <table className="w-full text-sm">
            <thead className="text-slate text-xs uppercase border-b border-line">
              <tr>
                <th className="text-left px-4 py-2">Tipe Kamar</th>
                <th className="text-right px-4 py-2">Room Nights</th>
                <th className="text-right px-4 py-2">Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {Object.entries(byRoomType).sort((a, b) => b[1].revenue - a[1].revenue).map(([type, d]) => (
                <tr key={type}>
                  <td className="px-4 py-2">{type}</td>
                  <td className="px-4 py-2 text-right">{d.nights}</td>
                  <td className="px-4 py-2 text-right">Rp {Math.round(d.revenue).toLocaleString('id-ID')}</td>
                </tr>
              ))}
              {Object.keys(byRoomType).length === 0 && (
                <tr><td colSpan={3} className="px-4 py-6 text-center text-slate text-xs">Tidak ada data di bulan ini.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
