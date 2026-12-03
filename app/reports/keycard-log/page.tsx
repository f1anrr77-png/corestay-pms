import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import { logKeyCard } from '@/app/reports/cashier-actions';

const ACTION_LABEL: Record<string, string> = { issued: 'Diserahkan', returned: 'Dikembalikan', lost: 'Hilang', reissued: 'Cetak Ulang' };
const ACTION_COLOR: Record<string, string> = {
  issued: 'bg-blue-100 text-blue-800', returned: 'bg-green-100 text-green-800',
  lost: 'bg-red-100 text-red-700', reissued: 'bg-amber-100 text-amber-800'
};

export default async function KeyCardLogPage({ searchParams }: { searchParams: { start?: string; end?: string } }) {
  const profile = await getProfile();
  const supabase = createClient();
  const today = new Date().toISOString().slice(0, 10);
  const start = searchParams?.start || today;
  const end = searchParams?.end || today;

  const { data: logs } = await supabase
    .from('keycard_logs')
    .select('*, rooms(room_number), reservations(guests(full_name)), profiles(full_name)')
    .gte('logged_at', start)
    .lte('logged_at', end + 'T23:59:59')
    .order('logged_at', { ascending: false });

  const { data: inHouse } = await supabase
    .from('reservations')
    .select('id, room_id, guests(full_name), rooms(room_number)')
    .eq('status', 'checked_in')
    .order('check_in_date');

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-3xl">
        <h1 className="font-display text-2xl text-ink mb-1">🔑 KeyCard Log Report</h1>
        <p className="text-slate text-sm mb-6">Catatan serah-terima kartu kamar</p>

        <div className="bg-white rounded-lg border border-line p-5 mb-6">
          <h2 className="font-semibold text-ink mb-3 text-sm">+ Catat Aktivitas KeyCard</h2>
          <form action={logKeyCard} className="grid grid-cols-2 gap-3">
            <select name="reservation_id" required className="border border-line rounded px-3 py-2 text-sm col-span-2">
              <option value="">Pilih tamu in-house…</option>
              {inHouse?.map((r: any) => (
                <option key={r.id} value={r.id}>{r.rooms?.room_number} — {r.guests?.full_name}</option>
              ))}
            </select>
            {/* room_id di-submit lewat hidden input yang disamakan manual dari opsi terpilih tidak bisa tanpa JS;
                jadi kita pilih kamar terpisah supaya tetap berfungsi tanpa client-side script. */}
            <select name="room_id" required className="border border-line rounded px-3 py-2 text-sm">
              <option value="">Pilih kamar…</option>
              {inHouse?.map((r: any) => (
                <option key={r.room_id} value={r.room_id}>{r.rooms?.room_number}</option>
              ))}
            </select>
            <select name="action" required className="border border-line rounded px-3 py-2 text-sm">
              <option value="issued">Diserahkan (Issued)</option>
              <option value="returned">Dikembalikan (Returned)</option>
              <option value="lost">Hilang (Lost)</option>
              <option value="reissued">Cetak Ulang (Reissued)</option>
            </select>
            <input name="card_number" placeholder="No. Kartu (opsional)" className="border border-line rounded px-3 py-2 text-sm" />
            <input name="notes" placeholder="Catatan (opsional)" className="border border-line rounded px-3 py-2 text-sm col-span-2" />
            <button className="bg-ink text-white text-sm px-4 py-2 rounded font-semibold col-span-2">+ Catat</button>
          </form>
        </div>

        <form method="get" className="flex gap-2 mb-4">
          <input type="date" name="start" defaultValue={start} className="border border-line rounded px-3 py-2 text-sm" />
          <input type="date" name="end" defaultValue={end} className="border border-line rounded px-3 py-2 text-sm" />
          <button className="bg-ink text-white text-sm px-4 py-2 rounded font-semibold">Tampilkan</button>
        </form>

        <div className="bg-white rounded-lg border border-line overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-mist text-slate text-xs uppercase">
              <tr>
                <th className="text-left px-4 py-3">Waktu</th>
                <th className="text-left px-4 py-3">Kamar</th>
                <th className="text-left px-4 py-3">Tamu</th>
                <th className="text-left px-4 py-3">Aksi</th>
                <th className="text-left px-4 py-3">No. Kartu</th>
                <th className="text-left px-4 py-3">Petugas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {logs?.map((l: any) => (
                <tr key={l.id}>
                  <td className="px-4 py-3">{new Date(l.logged_at).toLocaleString('id-ID')}</td>
                  <td className="px-4 py-3">{l.rooms?.room_number}</td>
                  <td className="px-4 py-3">{l.reservations?.guests?.full_name}</td>
                  <td className="px-4 py-3"><span className={`px-2 py-1 rounded text-xs font-semibold ${ACTION_COLOR[l.action]}`}>{ACTION_LABEL[l.action]}</span></td>
                  <td className="px-4 py-3">{l.card_number ?? '—'}</td>
                  <td className="px-4 py-3">{l.profiles?.full_name}</td>
                </tr>
              ))}
              {(!logs || logs.length === 0) && (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-slate text-sm">Belum ada log di rentang ini.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
