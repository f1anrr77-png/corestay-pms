import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';

export default async function NoShowListPage({ searchParams }: { searchParams: { start?: string; end?: string } }) {
  const profile = await getProfile();
  const supabase = createClient();

  const today = new Date().toISOString().slice(0, 10);
  const monthAgo = new Date(today + 'T00:00:00');
  monthAgo.setDate(monthAgo.getDate() - 30);
  const start = searchParams?.start || monthAgo.toISOString().slice(0, 10);
  const end = searchParams?.end || today;

  const { data: noShows } = await supabase
    .from('reservations')
    .select('*, guests(full_name, phone), rooms(room_number), profiles!reservations_cancelled_by_fkey(full_name)')
    .eq('status', 'no_show')
    .gte('cancelled_at', start)
    .lte('cancelled_at', end + 'T23:59:59')
    .order('cancelled_at', { ascending: false });

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-4xl">
        <h1 className="font-display text-2xl text-ink mb-1">👤‍🚫 No Show List</h1>
        <p className="text-slate text-sm mb-6">Daftar tamu yang tidak datang tanpa pembatalan (No Show)</p>

        <form method="get" className="flex gap-2 mb-6">
          <input type="date" name="start" defaultValue={start} className="border border-line rounded px-3 py-2 text-sm" />
          <input type="date" name="end" defaultValue={end} className="border border-line rounded px-3 py-2 text-sm" />
          <button className="bg-ink text-white text-sm px-4 py-2 rounded font-semibold">Tampilkan</button>
        </form>

        <div className="bg-white rounded-lg border border-line overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-mist text-slate text-xs uppercase">
              <tr>
                <th className="text-left px-4 py-3">Tamu</th>
                <th className="text-left px-4 py-3">Kamar</th>
                <th className="text-left px-4 py-3">Tgl Booking</th>
                <th className="text-left px-4 py-3">Ditandai</th>
                <th className="text-left px-4 py-3">Oleh</th>
                <th className="text-left px-4 py-3">Keterangan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {noShows?.map((r: any) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-medium">{r.guests?.full_name}</td>
                  <td className="px-4 py-3">{r.rooms?.room_number}</td>
                  <td className="px-4 py-3">{r.check_in_date} — {r.check_out_date}</td>
                  <td className="px-4 py-3">{r.cancelled_at ? new Date(r.cancelled_at).toLocaleString('id-ID') : '—'}</td>
                  <td className="px-4 py-3">{r.profiles?.full_name ?? '—'}</td>
                  <td className="px-4 py-3 text-xs text-slate">{r.remarks ?? '—'}</td>
                </tr>
              ))}
              {(!noShows || noShows.length === 0) && (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-slate text-sm">Tidak ada No Show di rentang ini.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
