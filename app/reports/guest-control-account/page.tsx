import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';

function rp(n: any) {
  return `Rp ${Math.round(Number(n ?? 0)).toLocaleString('id-ID')}`;
}

export default async function GuestControlAccountPage() {
  const profile = await getProfile();
  const supabase = createClient();

  // Control account = posisi saldo folio SEMUA tamu yang sedang in-house saat ini.
  const { data: inHouse } = await supabase
    .from('reservations')
    .select('id, check_in_date, check_out_date, guests(full_name), rooms(room_number)')
    .eq('status', 'checked_in');

  const ids = (inHouse ?? []).map((r: any) => r.id);

  const charges: Record<string, number> = {};
  const paid: Record<string, number> = {};
  if (ids.length > 0) {
    const [{ data: folio }, { data: pays }] = await Promise.all([
      supabase.from('folio_items').select('reservation_id, amount, service_amount, tax_amount').in('reservation_id', ids),
      supabase.from('payments').select('reservation_id, amount').in('reservation_id', ids)
    ]);
    for (const f of folio ?? []) {
      const k = f.reservation_id as string;
      charges[k] = (charges[k] ?? 0) + Number(f.amount) + Number(f.service_amount) + Number(f.tax_amount);
    }
    for (const p of pays ?? []) {
      const k = p.reservation_id as string;
      paid[k] = (paid[k] ?? 0) + Number(p.amount);
    }
  }

  const rows = (inHouse ?? [])
    .map((r: any) => {
      const c = charges[r.id] ?? 0;
      const p = paid[r.id] ?? 0;
      return { ...r, charges: c, paid: p, balance: c - p };
    })
    .sort((a: any, b: any) => (a.rooms?.room_number ?? '').localeCompare(b.rooms?.room_number ?? ''));

  const totalCharges = rows.reduce((s, r: any) => s + r.charges, 0);
  const totalPaid = rows.reduce((s, r: any) => s + r.paid, 0);
  const totalBalance = totalCharges - totalPaid;

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-4xl">
        <h1 className="font-display text-2xl text-ink mb-1">🎛️ Guest Control Account</h1>
        <p className="text-slate text-sm mb-6">Posisi saldo folio seluruh tamu yang sedang in-house saat ini (per {new Date().toLocaleString('id-ID')}).</p>

        <div className="grid grid-cols-3 gap-4 mb-6">
          <div className="bg-white rounded-lg border border-line p-4">
            <div className="text-xs text-slate uppercase font-semibold">Total Tagihan</div>
            <div className="text-lg font-display text-ink mt-1">{rp(totalCharges)}</div>
          </div>
          <div className="bg-white rounded-lg border border-line p-4">
            <div className="text-xs text-slate uppercase font-semibold">Total Dibayar / Deposit</div>
            <div className="text-lg font-display text-good mt-1">{rp(totalPaid)}</div>
          </div>
          <div className="bg-white rounded-lg border-2 border-brass p-4">
            <div className="text-xs text-slate uppercase font-semibold">Saldo Guest Ledger</div>
            <div className="text-lg font-display text-brass mt-1">{rp(totalBalance)}</div>
          </div>
        </div>

        <div className="bg-white rounded-lg border border-line overflow-hidden">
          <div className="px-4 py-3 font-semibold text-sm text-ink bg-mist">Tamu In-House ({rows.length})</div>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs uppercase text-slate">
                <th className="text-left px-4 py-2">Kamar</th>
                <th className="text-left px-4 py-2">Tamu</th>
                <th className="text-left px-4 py-2">CI – CO</th>
                <th className="text-right px-4 py-2">Tagihan</th>
                <th className="text-right px-4 py-2">Dibayar</th>
                <th className="text-right px-4 py-2">Saldo</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r: any) => (
                <tr key={r.id} className="border-t border-line">
                  <td className="px-4 py-2 font-medium">{r.rooms?.room_number}</td>
                  <td className="px-4 py-2">{r.guests?.full_name}</td>
                  <td className="px-4 py-2 text-slate text-xs">{r.check_in_date} – {r.check_out_date}</td>
                  <td className="px-4 py-2 text-right">{rp(r.charges)}</td>
                  <td className="px-4 py-2 text-right">{rp(r.paid)}</td>
                  <td className={`px-4 py-2 text-right font-semibold ${r.balance > 0 ? 'text-bad' : r.balance < 0 ? 'text-good' : ''}`}>
                    {rp(r.balance)}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-6 text-center text-slate text-xs">Tidak ada tamu in-house saat ini.</td></tr>
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr className="border-t-2 border-ink font-bold">
                  <td className="px-4 py-2" colSpan={3}>TOTAL</td>
                  <td className="px-4 py-2 text-right">{rp(totalCharges)}</td>
                  <td className="px-4 py-2 text-right">{rp(totalPaid)}</td>
                  <td className="px-4 py-2 text-right">{rp(totalBalance)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        <p className="text-[11px] text-slate mt-3">Saldo merah = tamu masih punya tagihan; hijau = deposit/pembayaran di muka melebihi tagihan.</p>
      </main>
    </div>
  );
}
