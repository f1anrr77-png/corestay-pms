import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';

function rp(n: any) {
  return `Rp ${Math.round(Number(n ?? 0)).toLocaleString('id-ID')}`;
}
const METHOD_META: Record<string, string> = {
  cash: '💵 Cash', card: '💳 Kartu', bank_transfer: '🏦 Transfer Bank',
  city_ledger: '📇 City Ledger', ewallet: '📱 E-Wallet', qris: '📷 QRIS'
};
const CATEGORY_LABEL: Record<string, string> = {
  room: 'Room Revenue', food: 'Food', beverage: 'Beverage', fb_sundry: 'F&B Sundry', other_sundry: 'Other Sundry'
};
const CATEGORY_ORDER = ['room', 'food', 'beverage', 'fb_sundry', 'other_sundry'];

export default async function SummaryOfSalesPage({ searchParams }: { searchParams: { date?: string } }) {
  const profile = await getProfile();
  const supabase = createClient();

  const today = new Date().toISOString().slice(0, 10);
  const date = searchParams?.date && /^\d{4}-\d{2}-\d{2}$/.test(searchParams.date) ? searchParams.date : today;

  const { data: sales } = await supabase
    .from('folio_items')
    .select('amount, service_amount, tax_amount, revenue_accounts(category)')
    .eq('transaction_date', date);
  const { data: payments } = await supabase.from('payments').select('amount, method').eq('transaction_date', date);

  const byCategory: Record<string, { amount: number; service: number; tax: number; count: number }> = {};
  for (const s of sales ?? []) {
    const cat = (s as any).revenue_accounts?.category ?? 'other_sundry';
    if (!byCategory[cat]) byCategory[cat] = { amount: 0, service: 0, tax: 0, count: 0 };
    byCategory[cat].amount += Number(s.amount);
    byCategory[cat].service += Number(s.service_amount);
    byCategory[cat].tax += Number(s.tax_amount);
    byCategory[cat].count += 1;
  }
  const grandNet = CATEGORY_ORDER.reduce((s, c) => s + (byCategory[c]?.amount ?? 0), 0);
  const grandService = CATEGORY_ORDER.reduce((s, c) => s + (byCategory[c]?.service ?? 0), 0);
  const grandTax = CATEGORY_ORDER.reduce((s, c) => s + (byCategory[c]?.tax ?? 0), 0);
  const grandTotal = grandNet + grandService + grandTax;

  const byMethod: Record<string, number> = {};
  for (const p of payments ?? []) byMethod[p.method] = (byMethod[p.method] || 0) + Number(p.amount);
  const totalCollected = Object.values(byMethod).reduce((a, b) => a + b, 0);

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-3xl">
        <h1 className="font-display text-2xl text-ink mb-1">🧾 Summary of Sales Report</h1>
        <p className="text-slate text-sm mb-6">Rekap total penjualan harian per departemen dan penerimaan kas per metode pembayaran.</p>

        <form method="get" className="flex gap-3 items-end mb-6 bg-white border border-line rounded-lg p-4">
          <div>
            <label className="text-xs text-slate block mb-1">Tanggal</label>
            <input type="date" name="date" defaultValue={date} className="border border-line rounded px-3 py-2 text-sm" />
          </div>
          <button className="bg-ink text-white text-sm px-4 py-2 rounded font-semibold">Tampilkan</button>
        </form>

        <div className="bg-white rounded-lg border border-line overflow-hidden mb-6">
          <div className="px-4 py-3 font-semibold text-sm text-ink bg-mist">Penjualan per Departemen — {date}</div>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs uppercase text-slate">
                <th className="text-left px-4 py-2">Kategori</th>
                <th className="text-right px-4 py-2">Nett</th>
                <th className="text-right px-4 py-2">Service</th>
                <th className="text-right px-4 py-2">Tax</th>
                <th className="text-right px-4 py-2">Total</th>
                <th className="text-right px-4 py-2">Trx</th>
              </tr>
            </thead>
            <tbody>
              {CATEGORY_ORDER.map((cat) => {
                const d = byCategory[cat] ?? { amount: 0, service: 0, tax: 0, count: 0 };
                return (
                  <tr key={cat} className="border-t border-line">
                    <td className="px-4 py-2 font-medium">{CATEGORY_LABEL[cat]}</td>
                    <td className="px-4 py-2 text-right">{rp(d.amount)}</td>
                    <td className="px-4 py-2 text-right text-slate">{rp(d.service)}</td>
                    <td className="px-4 py-2 text-right text-slate">{rp(d.tax)}</td>
                    <td className="px-4 py-2 text-right font-semibold">{rp(d.amount + d.service + d.tax)}</td>
                    <td className="px-4 py-2 text-right text-slate">{d.count}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-ink font-bold">
                <td className="px-4 py-2">GRAND TOTAL</td>
                <td className="px-4 py-2 text-right">{rp(grandNet)}</td>
                <td className="px-4 py-2 text-right">{rp(grandService)}</td>
                <td className="px-4 py-2 text-right">{rp(grandTax)}</td>
                <td className="px-4 py-2 text-right text-brass">{rp(grandTotal)}</td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div className="bg-white rounded-lg border border-line overflow-hidden mb-6">
          <div className="px-4 py-3 font-semibold text-sm text-ink bg-mist">Penerimaan Kas per Metode — {date}</div>
          <table className="w-full text-sm">
            <tbody>
              {Object.keys(METHOD_META).map((key) => (
                <tr key={key} className="border-t border-line">
                  <td className="px-4 py-2">{METHOD_META[key]}</td>
                  <td className="px-4 py-2 text-right">{byMethod[key] ? rp(byMethod[key]) : '—'}</td>
                </tr>
              ))}
              <tr className="border-t-2 border-ink font-bold">
                <td className="px-4 py-2">TOTAL DITERIMA</td>
                <td className="px-4 py-2 text-right">{rp(totalCollected)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="bg-mist rounded-lg border border-line p-4 text-xs text-slate">
          💡 Total Penjualan ({rp(grandTotal)}) bisa berbeda dari Total Diterima ({rp(totalCollected)}): selisihnya adalah tagihan yang masih outstanding di folio atau dipindah ke City Ledger.
        </div>
      </main>
    </div>
  );
}
