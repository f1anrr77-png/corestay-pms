import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';

const STATUS_COLOR: Record<string, string> = {
  booked: 'bg-amber-200',
  checked_in: 'bg-green-300',
  checked_out: 'bg-gray-200'
};

function addDays(dateStr: string, n: number) {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

export default async function ReservationChartPage({ searchParams }: { searchParams: { start?: string } }) {
  const profile = await getProfile();
  const supabase = createClient();

  const today = new Date().toISOString().slice(0, 10);
  const start = searchParams?.start || today;
  const days = 14;
  const end = addDays(start, days - 1);
  const dateCols = Array.from({ length: days }, (_, i) => addDays(start, i));

  const { data: rooms } = await supabase.from('rooms').select('id, room_number, room_types(name)').order('room_number');

  // Reservasi yang overlap dengan rentang tanggal chart, status booked/checked_in
  // (checked_out tidak perlu ditampilkan di depan lagi kecuali overlap hari ini)
  const { data: reservations } = await supabase
    .from('reservations')
    .select('id, room_id, check_in_date, check_out_date, status, guests(full_name)')
    .in('status', ['booked', 'checked_in'])
    .lt('check_in_date', end)
    .gt('check_out_date', start);

  const byRoom: Record<string, any[]> = {};
  for (const r of reservations ?? []) {
    if (!byRoom[r.room_id]) byRoom[r.room_id] = [];
    byRoom[r.room_id].push(r);
  }

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-full overflow-x-auto">
        <h1 className="font-display text-2xl text-ink mb-1">📊 Reservation Chart</h1>
        <p className="text-slate text-sm mb-6">Tape chart okupansi kamar — {days} hari ke depan</p>

        <form method="get" className="flex gap-2 mb-6">
          <input type="date" name="start" defaultValue={start} className="border border-line rounded px-3 py-2 text-sm" />
          <button className="bg-ink text-white text-sm px-4 py-2 rounded font-semibold">Tampilkan</button>
        </form>

        <div className="flex gap-3 mb-4 text-xs">
          <span className="flex items-center gap-1"><span className="w-3 h-3 bg-amber-200 inline-block rounded"></span> Booked</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 bg-green-300 inline-block rounded"></span> Checked-in</span>
        </div>

        <div className="bg-white rounded-lg border border-line overflow-x-auto">
          <table className="text-xs border-collapse">
            <thead>
              <tr>
                <th className="sticky left-0 bg-mist px-3 py-2 text-left border-b border-r border-line min-w-[90px]">Kamar</th>
                {dateCols.map((d) => (
                  <th key={d} className="px-2 py-2 border-b border-line text-center min-w-[70px] bg-mist">
                    {new Date(d + 'T00:00:00').toLocaleDateString('id-ID', { weekday: 'short', day: '2-digit', month: 'short' })}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rooms?.map((room: any) => (
                <tr key={room.id} className="border-b border-line">
                  <td className="sticky left-0 bg-white px-3 py-2 font-medium border-r border-line">
                    {room.room_number}
                    <div className="text-[10px] text-slate">{room.room_types?.name}</div>
                  </td>
                  {dateCols.map((d) => {
                    const match = (byRoom[room.id] ?? []).find((r) => r.check_in_date <= d && r.check_out_date > d);
                    return (
                      <td key={d} className={`px-2 py-2 text-center ${match ? STATUS_COLOR[match.status] : ''}`}>
                        {match ? (match.guests?.full_name ?? '').split(' ')[0] : ''}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
