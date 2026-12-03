import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';

function rp(n: any) { return `Rp ${Math.round(Number(n ?? 0)).toLocaleString('id-ID')}`; }

export default async function TransactionsByRoomPage({ searchParams }: { searchParams: { start?: string; end?: string } }) {
  const profile = await getProfile();
  const supabase = createClient();
  const today = new Date().toISOString().slice(0, 10);
  const start = searchParams?.start || today;
  const end = searchParams?.end || today;

  const { data: items } = await supabase
    .from('folio_items')
    .select('*, revenue_accounts(name), reservations(rooms(room_number), guests(full_name))')
    .gte('transaction_date', start)
    .lte('transaction_date', end)
    .order('transaction_date');

  const byRoom: Record<string, { room: string; guest: string; items: any[] }> = {};
  for (const it of items ?? []) {
    const room = (it as any).reservations?.rooms?.room_number ?? 'N/A';
    const guest = (it as any).reservations?.guests?.full_name ?? '—';
    if (!byRoom[room]) byRoom[room] = { room, guest, items: [] };
    byRoom[room].items.push(it);
  }
  const rooms = Object.values(byRoom).sort((a, b) => a.room.localeCompare(b.room, undefined, { numeric: true }));

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-4xl">
        <h1 className="font-display text-2xl text-ink mb-1">🛎️ Guest Transaction (Sort By Room)</h1>
        <p className="text-slate text-sm mb-6">Seluruh transaksi folio, dikelompokkan per kamar</p>

        <form method="get" className="flex gap-2 mb-6">
          <input type="date" name="start" defaultValue={start} className="border border-line rounded px-3 py-2 text-sm" />
          <input type="date" name="end" defaultValue={end} className="border border-line rounded px-3 py-2 text-sm" />
          <button className="bg-ink text-white text-sm px-4 py-2 rounded font-semibold">Tampilkan</button>
        </form>

        {rooms.map((r) => {
          const total = r.items.reduce((s, i) => s + Number(i.amount) + Number(i.service_amount) + Number(i.tax_amount), 0);
          return (
            <div key={r.room} className="bg-white rounded-lg border border-line overflow-hidden mb-4">
              <div className="px-4 py-3 font-semibold text-sm text-ink bg-mist flex justify-between">
                <span>Kamar {r.room} — {r.guest}</span>
                <span>{rp(total)}</span>
              </div>
              <table className="w-full text-xs">
                <tbody className="divide-y divide-line">
                  {r.items.map((it: any) => (
                    <tr key={it.id}>
                      <td className="px-4 py-2">{it.transaction_date}</td>
                      <td className="px-4 py-2">{it.revenue_accounts?.name}</td>
                      <td className="px-4 py-2 text-slate">{it.description}</td>
                      <td className="px-4 py-2 text-right font-medium">{rp(Number(it.amount) + Number(it.service_amount) + Number(it.tax_amount))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })}
        {rooms.length === 0 && <div className="bg-white rounded-lg border border-line p-8 text-center text-slate text-sm">Tidak ada transaksi di rentang ini.</div>}
      </main>
    </div>
  );
}
