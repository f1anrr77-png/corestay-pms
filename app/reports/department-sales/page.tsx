import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';

function rp(n: any) {
  return `Rp ${Math.round(Number(n ?? 0)).toLocaleString('id-ID')}`;
}

export default async function DepartmentSalesPage({ searchParams }: { searchParams: { start?: string; end?: string } }) {
  const profile = await getProfile();
  const supabase = createClient();

  const today = new Date().toISOString().slice(0, 10);
  const start = searchParams?.start || today;
  const end = searchParams?.end || today;

  // Semua transaksi (room, F&B, sundry) tercatat di folio_items, masing-masing
  // menempel ke revenue_accounts yang punya kolom `department`. Laporan ini
  // mengelompokkan total penjualan per departemen untuk rentang tanggal yang dipilih.
  const { data: rows } = await supabase
    .from('folio_items')
    .select('amount, service_amount, tax_amount, revenue_accounts(department, name, category)')
    .gte('transaction_date', start)
    .lte('transaction_date', end);

  type DeptTotal = { amount: number; service: number; tax: number; count: number; accounts: Record<string, number> };
  const byDept: Record<string, DeptTotal> = {};

  for (const r of rows ?? []) {
    const dept = (r as any).revenue_accounts?.department ?? 'Lainnya';
    const accName = (r as any).revenue_accounts?.name ?? 'Lainnya';
    if (!byDept[dept]) byDept[dept] = { amount: 0, service: 0, tax: 0, count: 0, accounts: {} };
    byDept[dept].amount += Number(r.amount);
    byDept[dept].service += Number(r.service_amount);
    byDept[dept].tax += Number(r.tax_amount);
    byDept[dept].count += 1;
    byDept[dept].accounts[accName] = (byDept[dept].accounts[accName] || 0) + Number(r.amount);
  }

  const depts = Object.entries(byDept).sort((a, b) => b[1].amount - a[1].amount);
  const grandTotal = depts.reduce((s, [, d]) => s + d.amount + d.service + d.tax, 0);
  const grandNet = depts.reduce((s, [, d]) => s + d.amount, 0);

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-4xl">
        <h1 className="font-display text-2xl text-ink mb-1">Departemen Sales</h1>
        <p className="text-slate text-sm mb-6">Rekap penjualan per departemen (Room, F&B, Sundry, dll)</p>

        <form className="flex gap-3 items-end mb-6 bg-white border border-line rounded-lg p-4">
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

        <div className="bg-white rounded-lg border border-line p-5 mb-6">
          <div className="grid grid-cols-3 gap-4 text-center mb-2">
            <div>
              <div className="text-xs text-slate">Total Nett Sales</div>
              <div className="font-display text-lg text-ink">{rp(grandNet)}</div>
            </div>
            <div>
              <div className="text-xs text-slate">Service + Tax</div>
              <div className="font-display text-lg text-ink">{rp(grandTotal - grandNet)}</div>
            </div>
            <div>
              <div className="text-xs text-slate">Grand Total</div>
              <div className="font-display text-lg text-brass">{rp(grandTotal)}</div>
            </div>
          </div>
        </div>

        {depts.length === 0 && (
          <div className="bg-white rounded-lg border border-line p-8 text-center text-slate text-sm">
            Belum ada transaksi pada rentang tanggal ini.
          </div>
        )}

        {depts.map(([dept, d]) => (
          <div key={dept} className="bg-white rounded-lg border border-line p-5 mb-4">
            <div className="flex justify-between items-center mb-3">
              <h2 className="font-semibold text-ink">{dept}</h2>
              <span className="text-xs text-slate">{d.count} transaksi</span>
            </div>
            <table className="w-full text-xs mb-3">
              <tbody className="divide-y divide-line">
                {Object.entries(d.accounts).sort((a, b) => b[1] - a[1]).map(([acc, amt]) => (
                  <tr key={acc}>
                    <td className="py-1.5 text-slate">{acc}</td>
                    <td className="py-1.5 text-right font-medium">{rp(amt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="grid grid-cols-3 gap-3 text-xs border-t border-line pt-3">
              <div><span className="text-slate">Nett:</span> <span className="font-semibold">{rp(d.amount)}</span></div>
              <div><span className="text-slate">Service:</span> <span className="font-semibold">{rp(d.service)}</span></div>
              <div><span className="text-slate">Tax:</span> <span className="font-semibold">{rp(d.tax)}</span></div>
            </div>
          </div>
        ))}
      </main>
    </div>
  );
}
