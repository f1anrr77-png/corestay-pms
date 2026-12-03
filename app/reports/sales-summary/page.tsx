import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';

function rp(n: any) { return `Rp ${Math.round(Number(n ?? 0)).toLocaleString('id-ID')}`; }

export default async function SummaryOfSalesReportPage({ searchParams }: { searchParams: { start?: string; end?: string } }) {
  const profile = await getProfile();
  const supabase = createClient();
  const today = new Date().toISOString().slice(0, 10);
  const start = searchParams?.start || today;
  const end = searchParams?.end || today;

  const { data: items } = await supabase
    .from('folio_items')
    .select('amount, service_amount, tax_amount, revenue_accounts(category, department, name)')
    .gte('transaction_date', start)
    .lte('transaction_date', end);

  const { data: payments } = await supabase
    .from('payments')
    .select('amount, method')
    .gte('transaction_date', start)
    .lte('transaction_date', end);

  const byCategory: Record<string, number> = {};
  let nett = 0, service = 0, tax = 0;
  for (const it of items ?? []) {
    const cat = (it as any).revenue_accounts?.category ?? 'other';
    byCategory[cat] = (byCategory[cat] || 0) + Number(it.amount);
    nett += Number(it.amount);
    service += Number(it.service_amount);
    tax += Number(it.tax_amount);
  }

  const byMethod: Record<string, number> = {};
  for (const p of payments ?? []) byMethod[p.method] = (byMethod[p.method] || 0) + Number(p.amount);
  const totalCollected = Object.values(byMethod).reduce((a, b) => a + b, 0);

  const catLabel: Record<string, string> = { room: 'Room', food: 'Food', beverage: 'Beverage', fb_sundry: 'F&B Sundry', other: 'Other', other_sundry: 'Other Sundry' };

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-3xl">
        <h1 className="font-display text-2xl text-ink mb-1">📋 Summary of Sales Report</h1>
        <p className="text-slate text-sm mb-6">Ringkasan penjualan seluruh kategori + total kas masuk</p>

        <form method="get" className="flex gap-2 mb-6">
          <input type="date" name="start" defaultValue={start} className="border border-line rounded px-3 py-2 text-sm" />
          <input type="date" name="end" defaultValue={end} className="border border-line rounded px-3 py-2 text-sm" />
          <button className="bg-ink text-white text-sm px-4 py-2 rounded font-semibold">Tampilkan</button>
        </form>

        <div className="bg-white rounded-lg border border-line overflow-hidden mb-6">
          <div className="px-4 py-3 font-semibold text-sm text-ink bg-mist">Penjualan per Kategori</div>
          <table className="w-full text-sm">
            <tbody className="divide-y divide-line">
              {Object.entries(byCategory).sort((a, b) => b[1] - a[1]).map(([cat, amt]) => (
                <tr key={cat}>
                  <td className="px-4 py-2">{catLabel[cat] ?? cat}</td>
                  <td className="px-4 py-2 text-right font-medium">{rp(amt)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-line font-semibold">
              <tr><td className="px-4 py-2">Nett Sales</td><td className="px-4 py-2 text-right">{rp(nett)}</td></tr>
              <tr><td className="px-4 py-2">Service</td><td className="px-4 py-2 text-right">{rp(service)}</td></tr>
              <tr><td className="px-4 py-2">Tax</td><td className="px-4 py-2 text-right">{rp(tax)}</td></tr>
              <tr className="text-brass"><td className="px-4 py-2">Grand Total</td><td className="px-4 py-2 text-right">{rp(nett + service + tax)}</td></tr>
            </tfoot>
          </table>
        </div>

        <div className="bg-white rounded-lg border border-line overflow-hidden">
          <div className="px-4 py-3 font-semibold text-sm text-ink bg-mist">Kas Masuk per Metode Pembayaran</div>
          <table className="w-full text-sm">
            <tbody className="divide-y divide-line">
              {Object.entries(byMethod).map(([m, amt]) => (
                <tr key={m}><td className="px-4 py-2 capitalize">{m.replace('_', ' ')}</td><td className="px-4 py-2 text-right font-medium">{rp(amt)}</td></tr>
              ))}
            </tbody>
            <tfoot className="border-t border-line font-semibold text-brass">
              <tr><td className="px-4 py-2">Total Diterima</td><td className="px-4 py-2 text-right">{rp(totalCollected)}</td></tr>
            </tfoot>
          </table>
        </div>
      </main>
    </div>
  );
}
