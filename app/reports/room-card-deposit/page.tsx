import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import { collectKeyDeposit, returnKeyDeposit } from '@/app/reports/cashier-actions';

function rp(n: any) { return `Rp ${Math.round(Number(n ?? 0)).toLocaleString('id-ID')}`; }

export default async function RoomCardDepositPage() {
  const profile = await getProfile();
  const supabase = createClient();

  const { data: deposits } = await supabase
    .from('key_deposits')
    .select('*, reservations(guests(full_name), rooms(room_number))')
    .order('collected_at', { ascending: false })
    .limit(100);

  const { data: inHouse } = await supabase
    .from('reservations')
    .select('id, guests(full_name), rooms(room_number)')
    .eq('status', 'checked_in')
    .order('check_in_date');

  const outstanding = (deposits ?? []).filter((d: any) => !d.returned_at);
  const totalHeld = outstanding.reduce((s: number, d: any) => s + Number(d.amount), 0);

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-3xl">
        <h1 className="font-display text-2xl text-ink mb-1">🗝️ Room Card Deposit Report</h1>
        <p className="text-slate text-sm mb-6">Deposit kunci/kartu kamar (refundable) — terpisah dari deposit tagihan di Folio</p>

        <div className="bg-white rounded-lg border border-line p-4 mb-6 text-center">
          <div className="text-xs text-slate mb-1">Total Deposit Kunci Tertahan (belum dikembalikan)</div>
          <div className="font-display text-2xl text-brass">{rp(totalHeld)}</div>
        </div>

        <div className="bg-white rounded-lg border border-line p-5 mb-6">
          <h2 className="font-semibold text-ink mb-3 text-sm">+ Terima Deposit Kunci</h2>
          <form action={collectKeyDeposit} className="grid grid-cols-2 gap-3">
            <select name="reservation_id" required className="border border-line rounded px-3 py-2 text-sm col-span-2">
              <option value="">Pilih tamu in-house…</option>
              {inHouse?.map((r: any) => (
                <option key={r.id} value={r.id}>{r.rooms?.room_number} — {r.guests?.full_name}</option>
              ))}
            </select>
            <input name="amount" type="number" min={1} required placeholder="Nominal deposit" className="border border-line rounded px-3 py-2 text-sm" />
            <select name="method" className="border border-line rounded px-3 py-2 text-sm">
              <option value="cash">Cash</option>
              <option value="card">Kartu</option>
            </select>
            <input name="notes" placeholder="Catatan (opsional)" className="border border-line rounded px-3 py-2 text-sm col-span-2" />
            <button className="bg-ink text-white text-sm px-4 py-2 rounded font-semibold col-span-2">+ Terima Deposit</button>
          </form>
        </div>

        <div className="bg-white rounded-lg border border-line overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-mist text-slate text-xs uppercase">
              <tr>
                <th className="text-left px-4 py-3">Kamar</th>
                <th className="text-left px-4 py-3">Tamu</th>
                <th className="text-right px-4 py-3">Nominal</th>
                <th className="text-left px-4 py-3">Diterima</th>
                <th className="text-left px-4 py-3">Status</th>
                <th className="text-right px-4 py-3">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {deposits?.map((d: any) => (
                <tr key={d.id}>
                  <td className="px-4 py-3">{d.reservations?.rooms?.room_number}</td>
                  <td className="px-4 py-3">{d.reservations?.guests?.full_name}</td>
                  <td className="px-4 py-3 text-right font-medium">{rp(d.amount)}</td>
                  <td className="px-4 py-3">{new Date(d.collected_at).toLocaleDateString('id-ID')}</td>
                  <td className="px-4 py-3">
                    {d.returned_at ? (
                      <span className="px-2 py-1 rounded text-xs font-semibold bg-green-100 text-green-800">Dikembalikan</span>
                    ) : (
                      <span className="px-2 py-1 rounded text-xs font-semibold bg-amber-100 text-amber-800">Tertahan</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {!d.returned_at && (
                      <form action={returnKeyDeposit.bind(null, d.id)}>
                        <button className="text-xs font-semibold text-good border border-good rounded px-2 py-1">Kembalikan</button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
              {(!deposits || deposits.length === 0) && (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-slate text-sm">Belum ada deposit kunci tercatat.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
