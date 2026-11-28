import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';

const STATUS_LABEL: Record<string, string> = {
  vacant_clean: 'Vacant Clean',
  vacant_dirty: 'Vacant Dirty',
  occupied: 'Occupied',
  inspected: 'Inspected',
  ooo: 'Out of Order'
};
const STATUS_COLOR: Record<string, string> = {
  vacant_clean: 'bg-green-100 text-green-800',
  vacant_dirty: 'bg-amber-100 text-amber-800',
  occupied: 'bg-red-100 text-red-700',
  inspected: 'bg-blue-100 text-blue-800',
  ooo: 'bg-gray-200 text-gray-700'
};

export default async function RoomStatusReportPage() {
  const profile = await getProfile();
  const supabase = createClient();

  const { data: rooms } = await supabase
    .from('rooms')
    .select('*, room_types(name)')
    .order('room_number');

  const { data: inHouse } = await supabase
    .from('reservations')
    .select('room_id, guests(full_name), check_out_date')
    .eq('status', 'checked_in');

  const guestByRoom: Record<string, any> = {};
  for (const r of inHouse ?? []) guestByRoom[(r as any).room_id] = r;

  const summary: Record<string, number> = {};
  for (const r of rooms ?? []) summary[r.status] = (summary[r.status] || 0) + 1;

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-4xl">
        <h1 className="font-display text-2xl text-ink mb-1">🗺️ Room Status Report</h1>
        <p className="text-slate text-sm mb-6">Rekap status seluruh kamar saat ini — {rooms?.length ?? 0} kamar</p>

        <div className="flex gap-3 mb-6 flex-wrap">
          {Object.entries(summary).map(([status, count]) => (
            <div key={status} className={`px-4 py-2 rounded-lg text-sm font-semibold ${STATUS_COLOR[status] ?? 'bg-gray-100'}`}>
              {STATUS_LABEL[status] ?? status}: {count}
            </div>
          ))}
        </div>

        <div className="bg-white rounded-lg border border-line overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-mist text-slate text-xs uppercase">
              <tr>
                <th className="text-left px-4 py-3">Kamar</th>
                <th className="text-left px-4 py-3">Tipe</th>
                <th className="text-left px-4 py-3">Lantai</th>
                <th className="text-left px-4 py-3">Status</th>
                <th className="text-left px-4 py-3">Tamu (jika occupied)</th>
                <th className="text-left px-4 py-3">C/O</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rooms?.map((r: any) => {
                const guest = guestByRoom[r.id];
                return (
                  <tr key={r.id}>
                    <td className="px-4 py-3 font-medium">{r.room_number}</td>
                    <td className="px-4 py-3">{r.room_types?.name}</td>
                    <td className="px-4 py-3">{r.floor}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-1 rounded text-xs font-semibold ${STATUS_COLOR[r.status] ?? 'bg-gray-100'}`}>
                        {STATUS_LABEL[r.status] ?? r.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">{guest?.guests?.full_name ?? '—'}</td>
                    <td className="px-4 py-3">{guest?.check_out_date ?? '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
