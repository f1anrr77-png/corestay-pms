import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';

function rp(n: any) {
  return `Rp ${Math.round(Number(n ?? 0)).toLocaleString('id-ID')}`;
}

export default async function ArTransferStatementPage({ searchParams }: { searchParams: { start?: string; end?: string } }) {
  const profile = await getProfile();
  const supabase = createClient();

  const today = new Date().toISOString().slice(0, 10);
  const start = searchParams?.start || `${today.slice(0, 7)}-01`;
  const end = searchParams?.end || today;

  // Transfer = tagihan folio tamu yang dipindah ke City Ledger saat check-out (reservation_id terisi).
  const { data: invoices } = await supabase
    .from('ar_invoices')
    .select('*, ar_accounts(company_name), reservations(guests(full_name), rooms(room_number))')
    .not('reservation_id', 'is', null)
    .gte('invoice_date', start)
    .lte('invoice_date', end)
    .order('invoice_date', { ascending: false });

  const rows = (invoices ?? []) as any[];
  const total = rows.reduce((s, i) => s + Number(i.amount), 0);
  const unpaid = rows.filter((i) => i.status === 'unpaid' || i.status === 'overdue').reduce((s, i) => s + Number(i.amount), 0);
  const paid = rows.filter((i) => i.status === 'paid').reduce((s, i) => s + Number(i.amount), 0);

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-4xl">
        <h1 className="font-display text-2xl text-ink mb-1">📇 Account Receivable Transfer Statement</h1>
        <p className="text-slate text-sm mb-6">Tagihan tamu yang dipindahkan dari Front Office ke City Ledger (AR) saat check-out.</p>

        <form method="get" className="flex gap-3 items-end mb-6 bg-white border border-line rounded-lg p-4">
          <div>
            <label className="text-xs text-slate block mb-1">Dari Tanggal</label>
            <input type="date" name="start" defaultValue={start} className="border border-line rounded px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="text-xs text-slate block mb-1">Sampai Tanggal</label>
            <input type="date" name="end" defaultValue={end} className="border border-line rounded px-3 py-2 text-sm" />
          </div>
          <button className="bg-ink text-white text-sm px-4 py-2 rounded font-semibold">Tampilkan</button>
        </form>

        <div className="grid grid-cols-3 gap-4 mb-6">
          <div className="bg-white rounded-lg border border-line p-4">
            <div className="text-xs text-slate uppercase font-semibold">Total Ditransfer</div>
            <div className="text-lg font-display text-ink mt-1">{rp(total)}</div>
          </div>
          <div className="bg-white rounded-lg border border-line p-4">
            <div className="text-xs text-slate uppercase font-semibold">Sudah Dibayar</div>
            <div className="text-lg font-display text-good mt-1">{rp(paid)}</div>
          </div>
          <div className="bg-white rounded-lg border-2 border-brass p-4">
            <div className="text-xs text-slate uppercase font-semibold">Outstanding</div>
            <div className="text-lg font-display text-brass mt-1">{rp(unpaid)}</div>
          </div>
        </div>

        <div className="bg-white rounded-lg border border-line overflow-x-auto">
          <div className="px-4 py-3 font-semibold text-sm text-ink bg-mist">Detail Transfer — {start} s/d {end}</div>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs uppercase text-slate">
                <th className="text-left px-4 py-2">Tanggal</th>
                <th className="text-left px-4 py-2">No. Invoice</th>
                <th className="text-left px-4 py-2">Kamar / Tamu</th>
                <th className="text-left px-4 py-2">Perusahaan</th>
                <th className="text-right px-4 py-2">Jumlah</th>
                <th className="text-left px-4 py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((i) => (
                <tr key={i.id} className="border-t border-line">
                  <td className="px-4 py-2">{i.invoice_date}</td>
                  <td className="px-4 py-2 text-slate">{i.invoice_no}</td>
                  <td className="px-4 py-2">{i.reservations?.rooms?.room_number ?? '—'} — {i.reservations?.guests?.full_name ?? '—'}</td>
                  <td className="px-4 py-2">{i.ar_accounts?.company_name}</td>
                  <td className="px-4 py-2 text-right">{rp(i.amount)}</td>
                  <td className="px-4 py-2">
                    <span className={`text-xs font-semibold px-2 py-1 rounded ${i.status === 'paid' ? 'bg-green-100 text-good' : 'bg-amber-100 text-amber-800'}`}>
                      {i.status === 'paid' ? 'Lunas' : 'Outstanding'}
                    </span>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-6 text-center text-slate text-xs">Tidak ada transfer City Ledger pada periode ini.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
