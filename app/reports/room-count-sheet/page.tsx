import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';

const STATUS_LABEL: Record<string, string> = {
  vacant_clean: 'Vacant Clean', vacant_dirty: 'Vacant Dirty', occupied: 'Occupied', inspected: 'Inspected', ooo: 'Out of Order'
};

export default async function RoomCountSheetPage() {
  const profile = await getProfile();
  const supabase = createClient();

  const { data: rooms } = await supabase.from('rooms').select('status, room_types(name)');
  const { data: roomTypes } = await supabase.from('room_types').select('id, name').order('name');

  const statuses = ['vacant_clean', 'vacant_dirty', 'occupied', 'inspected', 'ooo'];
  const grid: Record<string, Record<string, number>> = {};
  for (const rt of roomTypes ?? []) {
    grid[rt.name] = {};
    for (const s of statuses) grid[rt.name][s] = 0;
  }
  for (const r of rooms ?? []) {
    const typeName = (r as any).room_types?.name ?? 'Lainnya';
    if (!grid[typeName]) { grid[typeName] = {}; for (const s of statuses) grid[typeName][s] = 0; }
    grid[typeName][r.status] = (grid[typeName][r.status] || 0) + 1;
  }

  const colTotals: Record<string, number> = {};
  for (const s of statuses) colTotals[s] = Object.values(grid).reduce((sum, row) => sum + (row[s] || 0), 0);
  const grandTotal = Object.values(colTotals).reduce((a, b) => a + b, 0);

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-3xl">
        <h1 className="font-display text-2xl text-ink mb-1">📋 Room Count Sheet</h1>
        <p className="text-slate text-sm mb-6">Lembar hitung kamar per status &amp; tipe — dipakai Night Audit untuk rekonsiliasi fisik vs sistem</p>

        <div className="bg-white rounded-lg border border-line overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-mist text-slate text-xs uppercase">
              <tr>
                <th className="text-left px-4 py-3">Tipe Kamar</th>
                {statuses.map((s) => <th key={s} className="text-right px-4 py-3">{STATUS_LABEL[s]}</th>)}
                <th className="text-right px-4 py-3">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {Object.entries(grid).map(([typeName, row]) => {
                const rowTotal = statuses.reduce((s, st) => s + (row[st] || 0), 0);
                return (
                  <tr key={typeName}>
                    <td className="px-4 py-3 font-medium">{typeName}</td>
                    {statuses.map((s) => <td key={s} className="px-4 py-3 text-right">{row[s] || 0}</td>)}
                    <td className="px-4 py-3 text-right font-semibold">{rowTotal}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="border-t-2 border-ink font-semibold">
              <tr>
                <td className="px-4 py-3">Total</td>
                {statuses.map((s) => <td key={s} className="px-4 py-3 text-right">{colTotals[s]}</td>)}
                <td className="px-4 py-3 text-right text-brass">{grandTotal}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </main>
    </div>
  );
}
