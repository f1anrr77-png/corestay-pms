import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';

function rp(n: any) {
  return `Rp ${Math.round(Number(n ?? 0)).toLocaleString('id-ID')}`;
}

export default async function DailyRoomSalesPage({ searchParams }: { searchParams: { date?: string } }) {
  const profile = await getProfile();
  const supabase = createClient();

  const today = new Date().toISOString().slice(0, 10);
  const date = searchParams?.date && /^\d{4}-\d{2}-\d{2}$/.test(searchParams.date) ? searchParams.date : today;

  // "Terjual" = kamar yang benar-benar dihuni pada malam tsb (checked_in / checked_out).
  const { data: reservations } = await supabase
    .from('reservations')
    .select('id, room_rate, adults, children, discount_percent, extra_bed_charge, breakfast_included, source, guests(full_name), rooms(room_number, room_types(name))')
    .in('status', ['checked_in', 'checked_out'])
    .lte('check_in_date', date)
    .gt('check_out_date', date);

  const rows = ((reservations ?? []) as any[]).sort((a, b) => (a.rooms?.room_number ?? '').localeCompare(b.rooms?.room_number ?? '', 'id', { numeric: true }));
  const net = (r: any) => Number(r.room_rate) * (1 - Number(r.discount_percent || 0) / 100);
  const totalRevenue = rows.reduce((s, r) => s + net(r), 0);
  const totalExtraBed = rows.reduce((s, r) => s + Number(r.extra_bed_charge || 0), 0);
  const avgRate = rows.length > 0 ? totalRevenue / rows.length : 0;

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-5xl">
        <h1 className="font-display text-2xl text-ink mb-1">🛏️ Daily Room Sales Report</h1>
        <p className="text-slate text-sm mb-6">Daftar kamar terjual (dihuni) pada tanggal tertentu beserta rate dan sumber booking.</p>

        <form method="get" className="flex gap-3 items-end mb-6 bg-white border border-line rounded-lg p-4">
          <div>
            <label className="text-xs text-slate block mb-1">Tanggal</label>
            <input type="date" name="date" defaultValue={date} className="border border-line rounded px-3 py-2 text-sm" />
          </div>
          <button className="bg-ink text-white text-sm px-4 py-2 rounded font-semibold">Tampilkan</button>
        </form>

        <div className="grid grid-cols-3 gap-4 mb-6">
          <div className="bg-white rounded-lg border border-line p-4">
            <div className="text-xs text-slate uppercase font-semibold">Kamar Terjual</div>
            <div className="text-2xl font-display text-ink mt-1">{rows.length}</div>
          </div>
          <div className="bg-white rounded-lg border border-line p-4">
            <div className="text-xs text-slate uppercase font-semibold">Rata-rata Rate (ADR)</div>
            <div className="text-lg font-display text-ink mt-1">{rp(avgRate)}</div>
          </div>
          <div className="bg-white rounded-lg border border-line p-4">
            <div className="text-xs text-slate uppercase font-semibold">Total Room Revenue</div>
            <div className="text-lg font-display text-brass mt-1">{rp(totalRevenue)}</div>
          </div>
        </div>

        <div className="bg-white rounded-lg border border-line overflow-x-auto">
          <div className="px-4 py-3 font-semibold text-sm text-ink bg-mist">Detail Kamar Terjual — {date}</div>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs uppercase text-slate">
                <th className="text-left px-4 py-2">Kamar</th>
                <th className="text-left px-4 py-2">Tipe</th>
                <th className="text-left px-4 py-2">Tamu</th>
                <th className="text-right px-4 py-2">Pax</th>
                <th className="text-right px-4 py-2">Rate</th>
                <th className="text-right px-4 py-2">Disc</th>
                <th className="text-right px-4 py-2">Extra Bed</th>
                <th className="text-left px-4 py-2">Bfast</th>
                <th className="text-left px-4 py-2">Sumber</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-line">
                  <td className="px-4 py-2 font-medium">{r.rooms?.room_number}</td>
                  <td className="px-4 py-2 text-slate">{r.rooms?.room_types?.name ?? '—'}</td>
                  <td className="px-4 py-2">{r.guests?.full_name}</td>
                  <td className="px-4 py-2 text-right">{r.adults}A{r.children ? `/${r.children}C` : ''}</td>
                  <td className="px-4 py-2 text-right">{rp(r.room_rate)}</td>
                  <td className="px-4 py-2 text-right">{Number(r.discount_percent) ? `${r.discount_percent}%` : '—'}</td>
                  <td className="px-4 py-2 text-right">{Number(r.extra_bed_charge) ? rp(r.extra_bed_charge) : '—'}</td>
                  <td className="px-4 py-2">{r.breakfast_included ? '✓' : '✕'}</td>
                  <td className="px-4 py-2 text-slate">{r.source || 'Walk In'}</td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={9} className="px-4 py-6 text-center text-slate text-xs">Tidak ada kamar terjual pada tanggal ini.</td></tr>
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr className="border-t-2 border-ink font-bold text-xs">
                  <td className="px-4 py-2" colSpan={4}>TOTAL ({rows.length} kamar)</td>
                  <td className="px-4 py-2 text-right">{rp(totalRevenue)}</td>
                  <td></td>
                  <td className="px-4 py-2 text-right">{rp(totalExtraBed)}</td>
                  <td colSpan={2}></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </main>
    </div>
  );
}
