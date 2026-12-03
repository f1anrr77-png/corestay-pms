import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';

function rp(n: any) { return `Rp ${Math.round(Number(n ?? 0)).toLocaleString('id-ID')}`; }

export default async function GuestLedgerReportPage() {
  const profile = await getProfile();
  const supabase = createClient();

  const { data: inHouse } = await supabase
    .from('reservations')
    .select('id, check_in_date, check_out_date, guests(full_name), rooms(room_number)')
    .eq('status', 'checked_in')
    .order('check_in_date');

  const ids = (inHouse ?? []).map((r: any) => r.id);
  const { data: charges } = ids.length
    ? await supabase.from('folio_items').select('reservation_id, amount, service_amount, tax_amount, revenue_accounts(name)').in('reservation_id', ids)
    : { data: [] };
  const { data: payments } = ids.length
    ? await supabase.from('payments').select('reservation_id, amount').in('reservation_id', ids)
    : { data: [] };

  const ledger = (inHouse ?? []).map((r: any) => {
    const myCharges = (charges ?? []).filter((c: any) => c.reservation_id === r.id);
    const totalCharges = myCharges.reduce((s: number, c: any) => s + Number(c.amount) + Number(c.service_amount) + Number(c.tax_amount), 0);
    const totalPaid = (payments ?? []).filter((p: any) => p.reservation_id === r.id).reduce((s: number, p: any) => s + Number(p.amount), 0);
    return { ...r, totalCharges, totalPaid, balance: totalCharges - totalPaid, lineCount: myCharges.length };
  });

  const grandTotal = ledger.reduce((s, l) => s + l.balance, 0);

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-4xl">
        <h1 className="font-display text-2xl text-ink mb-1">📗 Guest Ledger Report</h1>
        <p className="text-slate text-sm mb-6">Buku besar pembantu piutang tamu (Accounts Receivable — Guest Ledger)</p>

        <div className="bg-white rounded-lg border border-line overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-mist text-slate text-xs uppercase">
              <tr>
                <th className="text-left px-4 py-3">Kamar</th>
                <th className="text-left px-4 py-3">Tamu</th>
                <th className="text-left px-4 py-3">Check-in</th>
                <th className="text-right px-4 py-3">Total Charge</th>
                <th className="text-right px-4 py-3">Total Bayar</th>
                <th className="text-right px-4 py-3">Saldo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {ledger.map((l: any) => (
                <tr key={l.id}>
                  <td className="px-4 py-3">{l.rooms?.room_number}</td>
                  <td className="px-4 py-3">{l.guests?.full_name}</td>
                  <td className="px-4 py-3">{l.check_in_date}</td>
                  <td className="px-4 py-3 text-right">{rp(l.totalCharges)}</td>
                  <td className="px-4 py-3 text-right">{rp(l.totalPaid)}</td>
                  <td className={`px-4 py-3 text-right font-semibold ${l.balance > 0 ? 'text-bad' : 'text-good'}`}>{rp(l.balance)}</td>
                </tr>
              ))}
              {ledger.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-slate text-sm">Tidak ada tamu in-house.</td></tr>
              )}
            </tbody>
            <tfoot className="border-t-2 border-ink font-semibold">
              <tr>
                <td colSpan={5} className="px-4 py-3">Grand Total Guest Ledger</td>
                <td className="px-4 py-3 text-right text-brass">{rp(grandTotal)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </main>
    </div>
  );
}
