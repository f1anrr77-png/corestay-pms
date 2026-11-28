import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';

const STATUS_LABEL: Record<string, string> = {
  vacant_clean: 'Vacant Clean',
  vacant_dirty: 'Vacant Dirty',
  occupied: 'Occupied',
  ooo: 'Out of Order',
  inspected: 'Inspected'
};
const STATUS_STYLE: Record<string, string> = {
  vacant_clean: 'bg-green-100 text-good',
  inspected: 'bg-green-100 text-good',
  vacant_dirty: 'bg-amber-100 text-amber-800',
  occupied: 'bg-blue-100 text-blue-800',
  ooo: 'bg-red-100 text-bad'
};

export default async function RoomCountSheetPage() {
  const profile = await getProfile();
  const supabase = createClient();

  const { data: rooms } = await supabase
    .from('rooms')
    .select('id, room_number, floor, status, room_types(name)')
    .order('room_number');

  const { data: inHouse } = await supabase
    .from('reservations')
    .select('room_id, adults, children, check_out_date, guests(full_name)')
    .eq('status', 'checked_in');

  const guestByRoom = new Map<string, any>();
  for (const r of inHouse ?? []) guestByRoom.set(r.room_id as string, r);

  const list = rooms ?? [];
  const byStatus: Record<string, number> = {};
  const byType: Record<string, { total: number; occupied: number; vacant: number; ooo: number }> = {};
  for (const r of list as any[]) {
    byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
    const t = r.room_types?.name ?? 'Tanpa Tipe';
    if (!byType[t]) byType[t] = { total: 0, occupied: 0, vacant: 0, ooo: 0 };
    byType[t].total += 1;
    if (r.status === 'occupied') byType[t].occupied += 1;
    else if (r.status === 'ooo') byType[t].ooo += 1;
    else byType[t].vacant += 1;
  }

  const totalRooms = list.length;
  const occupied = byStatus['occupied'] ?? 0;
  const ooo = byStatus['ooo'] ?? 0;
  const sellable = totalRooms - ooo;
  const occPct = sellable > 0 ? (occupied / sellable) * 100 : 0;
  const totalPax = (inHouse ?? []).reduce((s, r: any) => s + Number(r.adults || 0) + Number(r.children || 0), 0);

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-4xl">
        <h1 className="font-display text-2xl text-ink mb-1">🔢 Room Count Sheet</h1>
        <p className="text-slate text-sm mb-6">Lembar hitung fisik kamar per {new Date().toLocaleString('id-ID')} — dipakai untuk mencocokkan status sistem dengan kondisi lapangan.</p>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-6">
          {[
            ['Total Kamar', totalRooms],
            ['Occupied', occupied],
            ['Vacant', totalRooms - occupied - ooo],
            ['Out of Order', ooo],
            ['Okupansi', `${occPct.toFixed(1)}%`]
          ].map(([label, val]) => (
            <div key={String(label)} className="bg-white rounded-lg border border-line p-3">
              <div className="text-[11px] text-slate uppercase font-semibold">{label}</div>
              <div className="text-xl font-display text-ink mt-1">{val}</div>
            </div>
          ))}
        </div>
        <p className="text-xs text-slate mb-6">Total tamu in-house: <strong>{totalPax} pax</strong></p>

        <div className="bg-white rounded-lg border border-line overflow-hidden mb-6">
          <div className="px-4 py-3 font-semibold text-sm text-ink bg-mist">Rekap per Tipe Kamar</div>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs uppercase text-slate">
                <th className="text-left px-4 py-2">Tipe</th>
                <th className="text-right px-4 py-2">Total</th>
                <th className="text-right px-4 py-2">Occupied</th>
                <th className="text-right px-4 py-2">Vacant</th>
                <th className="text-right px-4 py-2">OOO</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(byType).map(([name, t]) => (
                <tr key={name} className="border-t border-line">
                  <td className="px-4 py-2 font-medium">{name}</td>
                  <td className="px-4 py-2 text-right">{t.total}</td>
                  <td className="px-4 py-2 text-right">{t.occupied}</td>
                  <td className="px-4 py-2 text-right">{t.vacant}</td>
                  <td className="px-4 py-2 text-right">{t.ooo}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bg-white rounded-lg border border-line overflow-hidden">
          <div className="px-4 py-3 font-semibold text-sm text-ink bg-mist">Daftar Kamar</div>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs uppercase text-slate">
                <th className="text-left px-4 py-2">Kamar</th>
                <th className="text-left px-4 py-2">Tipe</th>
                <th className="text-left px-4 py-2">Lantai</th>
                <th className="text-left px-4 py-2">Status</th>
                <th className="text-left px-4 py-2">Tamu</th>
                <th className="text-left px-4 py-2">CO</th>
                <th className="text-center px-4 py-2">Cek Fisik</th>
              </tr>
            </thead>
            <tbody>
              {(list as any[]).map((r) => {
                const g = guestByRoom.get(r.id);
                return (
                  <tr key={r.id} className="border-t border-line">
                    <td className="px-4 py-2 font-medium">{r.room_number}</td>
                    <td className="px-4 py-2 text-slate">{r.room_types?.name ?? '—'}</td>
                    <td className="px-4 py-2 text-slate">{r.floor ?? '—'}</td>
                    <td className="px-4 py-2">
                      <span className={`text-xs font-semibold px-2 py-1 rounded ${STATUS_STYLE[r.status] ?? ''}`}>{STATUS_LABEL[r.status] ?? r.status}</span>
                    </td>
                    <td className="px-4 py-2">{g?.guests?.full_name ?? '—'}</td>
                    <td className="px-4 py-2 text-xs text-slate">{g?.check_out_date ?? '—'}</td>
                    <td className="px-4 py-2 text-center">☐</td>
                  </tr>
                );
              })}
              {list.length === 0 && (
                <tr><td colSpan={7} className="px-4 py-6 text-center text-slate text-xs">Belum ada kamar terdaftar.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
