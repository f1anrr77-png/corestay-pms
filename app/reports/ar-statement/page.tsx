import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';

function rp(n: any) { return `Rp ${Math.round(Number(n ?? 0)).toLocaleString('id-ID')}`; }

export default async function ARTransferStatementPage({ searchParams }: { searchParams: { ar_account_id?: string; start?: string; end?: string } }) {
  const profile = await getProfile();
  const supabase = createClient();
  const today = new Date().toISOString().slice(0, 10);
  const monthAgo = new Date(today + 'T00:00:00'); monthAgo.setDate(monthAgo.getDate() - 30);
  const start = searchParams?.start || monthAgo.toISOString().slice(0, 10);
  const end = searchParams?.end || today;

  const { data: arAccounts } = await supabase.from('ar_accounts').select('id, company_name').order('company_name');
  const selectedId = searchParams?.ar_account_id || arAccounts?.[0]?.id;

  const { data: invoices } = selectedId
    ? await supabase
        .from('ar_invoices')
        .select('*, reservations(guests(full_name), rooms(room_number))')
        .eq('ar_account_id', selectedId)
        .gte('invoice_date', start)
        .lte('invoice_date', end)
        .order('invoice_date')
    : { data: [] };

  const totalCharged = (invoices ?? []).reduce((s, i) => s + Number(i.amount), 0);
  const totalPaid = (invoices ?? []).filter((i: any) => i.status === 'paid').reduce((s, i) => s + Number(i.amount), 0);
  const outstanding = totalCharged - totalPaid;
  const selectedAccount = arAccounts?.find((a: any) => a.id === selectedId);

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-4xl">
        <h1 className="font-display text-2xl text-ink mb-1">📇 Account Receivable Transfer Statement</h1>
        <p className="text-slate text-sm mb-6">Statement tagihan City Ledger per perusahaan (AR Account)</p>

        <form method="get" className="flex gap-2 mb-6">
          <select name="ar_account_id" defaultValue={selectedId} className="border border-line rounded px-3 py-2 text-sm flex-1">
            {arAccounts?.map((a: any) => <option key={a.id} value={a.id}>{a.company_name}</option>)}
          </select>
          <input type="date" name="start" defaultValue={start} className="border border-line rounded px-3 py-2 text-sm" />
          <input type="date" name="end" defaultValue={end} className="border border-line rounded px-3 py-2 text-sm" />
          <button className="bg-ink text-white text-sm px-4 py-2 rounded font-semibold">Tampilkan</button>
        </form>

        {selectedAccount && (
          <div className="bg-white rounded-lg border border-line p-4 mb-6">
            <h2 className="font-semibold text-ink">{selectedAccount.company_name}</h2>
          </div>
        )}

        <div className="bg-white rounded-lg border border-line overflow-hidden mb-6">
          <table className="w-full text-sm">
            <thead className="bg-mist text-slate text-xs uppercase">
              <tr>
                <th className="text-left px-4 py-3">No. Invoice</th>
                <th className="text-left px-4 py-3">Tgl</th>
                <th className="text-left px-4 py-3">Tamu/Kamar</th>
                <th className="text-left px-4 py-3">Status</th>
                <th className="text-right px-4 py-3">Nominal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {invoices?.map((inv: any) => (
                <tr key={inv.id}>
                  <td className="px-4 py-3">{inv.invoice_no ?? '—'}</td>
                  <td className="px-4 py-3">{inv.invoice_date}</td>
                  <td className="px-4 py-3">{inv.reservations?.guests?.full_name ?? '—'} {inv.reservations?.rooms?.room_number ? `(${inv.reservations.rooms.room_number})` : ''}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-1 rounded text-xs font-semibold ${inv.status === 'paid' ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>{inv.status}</span>
                  </td>
                  <td className="px-4 py-3 text-right font-medium">{rp(inv.amount)}</td>
                </tr>
              ))}
              {(!invoices || invoices.length === 0) && (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-slate text-sm">Tidak ada transaksi di rentang ini.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-3 gap-4">
          <div className="bg-white rounded-lg border border-line p-4 text-center">
            <div className="text-xs text-slate mb-1">Total Ditagih</div>
            <div className="font-display text-lg text-ink">{rp(totalCharged)}</div>
          </div>
          <div className="bg-white rounded-lg border border-line p-4 text-center">
            <div className="text-xs text-slate mb-1">Sudah Dibayar</div>
            <div className="font-display text-lg text-good">{rp(totalPaid)}</div>
          </div>
          <div className="bg-white rounded-lg border border-line p-4 text-center">
            <div className="text-xs text-slate mb-1">Outstanding</div>
            <div className="font-display text-lg text-bad">{rp(outstanding)}</div>
          </div>
        </div>
      </main>
    </div>
  );
}
