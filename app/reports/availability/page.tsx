import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';

export default async function RoomAvailabilityPage({ searchParams }: { searchParams: { start?: string; end?: string } }) {
  const profile = await getProfile();
  const supabase = createClient();

  const today = new Date().toISOString().slice(0, 10);
  const start = searchParams.start || today;
  const nextWeek = new Date(today + 'T00:00:00');
  nextWeek.setDate(nextWeek.getDate() + 7);
  const end = searchParams.end || nextWeek.toISOString().slice(0, 10);

  const { data: rooms } = await supabase
    .from('rooms')
    .select('id, room_number, floor, status, room_types(name)')
    .neq('status', 'ooo')
    .order('room_number');

  const { data: overlapping } = await supabase
    .from('reservations')
    .select('room_id')
    .in('status', ['booked', 'checked_in'])
    .lt('check_in_date', end)
    .gt('check_out_date', start);

  const bookedRoomIds = new Set((overlapping ?? []).map((r: any) => r.room_id));
  const available = (rooms ?? []).filter((r: any) => !bookedRoomIds.has(r.id));
  const unavailable = (rooms ?? []).filter((r: any) => bookedRoomIds.has(r.id));

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-2xl">
        <h1 className="font-display text-2xl text-ink mb-1">🗓️ Room Availability</h1>
        <p className="text-slate text-sm mb-6">Cek kamar kosong untuk rentang tanggal tertentu</p>

        <form method="get" className="flex gap-2 mb-6">
          <input type="date" name="start" defaultValue={start} className="border border-line rounded px-3 py-2 text-sm" />
          <input type="date" name="end" defaultValue={end} className="border border-line rounded px-3 py-2 text-sm" />
          <button className="bg-ink text-white text-sm px-4 py-2 rounded font-semibold">Cek</button>
        </form>

        <div className="bg-white rounded-lg border border-line p-5 mb-6">
          <div className="text-xs text-slate mb-1">Kamar Tersedia</div>
          <div className="text-2xl font-semibold text-good mb-3">{available.length} kamar</div>
          <div className="grid grid-cols-4 gap-2">
            {available.map((r: any) => (
              <div key={r.id} className="bg-green-50 border border-green-200 rounded px-2 py-1.5 text-xs">
                <div className="font-semibold">{r.room_number}</div>
                <div className="text-slate">{r.room_types?.name}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-lg border border-line p-5">
          <div className="text-xs text-slate mb-1">Kamar Terisi/Booked ({start} – {end})</div>
          <div className="text-2xl font-semibold text-bad mb-3">{unavailable.length} kamar</div>
          <div className="grid grid-cols-4 gap-2">
            {unavailable.map((r: any) => (
              <div key={r.id} className="bg-red-50 border border-red-200 rounded px-2 py-1.5 text-xs">
                <div className="font-semibold">{r.room_number}</div>
                <div className="text-slate">{r.room_types?.name}</div>
              </div>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
