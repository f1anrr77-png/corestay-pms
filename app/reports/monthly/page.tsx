import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';

function monthRange(year: number, month: number) {
  const start = `${year}-${String(month).padStart(2, '0')}-01`;
  const end = new Date(year, month, 0).toISOString().slice(0, 10);
  return { start, end };
}

export default async function MonthlyReportPage({ searchParams }: { searchParams: { year?: string; month?: string } }) {
  const profile = await getProfile();
  const supabase = createClient();

  const now = new Date();
  const year = Number(searchParams.year) || now.getFullYear();
  const month = Number(searchParams.month) || now.getMonth() + 1;
  const { start, end } = monthRange(year, month);

  const { data: revenueRows } = await supabase
    .from('folio_items')
    .select('amount, revenue_accounts(category)')
    .gte('transaction_date', start)
    .lte('transaction_date', end);

  const revenueByCategory: Record<string, number> = {};
  for (const r of revenueRows ?? []) {
    const cat = (r as any).revenue_accounts?.category ?? 'other';
    revenueByCategory[cat] = (revenueByCategory[cat] || 0) + Number(r.amount);
  }
  const totalRevenue = Object.values(revenueByCategory).reduce((a, b) => a + b, 0);

  const { data: apRows } = await supabase
    .from('ap_invoices')
    .select('amount, status')
    .gte('invoice_date', start)
    .lte('invoice_date', end);
  const apTotal = apRows?.reduce((s: number, i: any) => s + Number(i.amount), 0) ?? 0;
  const apUnpaid = apRows?.filter((i: any) => i.status === 'unpaid').reduce((s: number, i: any) => s + Number(i.amount), 0) ?? 0;

  const { data: arRows } = await supabase
    .from('ar_invoices')
    .select('amount, status')
    .gte('invoice_date', start)
    .lte('invoice_date', end);
  const arTotal = arRows?.reduce((s: number, i: any) => s + Number(i.amount), 0) ?? 0;
  const arUnpaid = arRows?.filter((i: any) => i.status === 'unpaid').reduce((s: number, i: any) => s + Number(i.amount), 0) ?? 0;

  const { data: cashierRows } = await supabase
    .from('general_cashier_log')
    .select('amount_received')
    .gte('handover_date', start)
    .lte('handover_date', end);
  const cashierTotal = cashierRows?.reduce((s: number, r: any) => s + Number(r.amount_received), 0) ?? 0;

  const monthNames = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'finance'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-3xl">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="font-display text-2xl text-ink">📅 Laporan Bulanan</h1>
            <p className="text-slate text-sm">Ringkasan operasional & keuangan bulanan (Back Office)</p>
          </div>
          <form method="get" className="flex gap-2">
            <select name="month" defaultValue={month} className="border border-line rounded px-2 py-1.5 text-sm">
              {monthNames.map((m, idx) => <option key={m} value={idx + 1}>{m}</option>)}
            </select>
            <input type="number" name="year" defaultValue={year} className="w-20 border border-line rounded px-2 py-1.5 text-sm" />
            <button className="bg-ink text-white text-sm px-3 py-1.5 rounded font-semibold">Tampilkan</button>
          </form>
        </div>

        <div className="text-center mb-6">
          <div className="font-display text-lg text-ink">{monthNames[month - 1]} {year}</div>
        </div>

        <div className="bg-white rounded-lg border border-line p-6 mb-6">
          <h2 className="font-semibold text-ink mb-3">💰 Pendapatan</h2>
          <table className="w-full text-sm">
            <tbody>
              {Object.entries(revenueByCategory).map(([cat, amount]) => (
                <tr key={cat} className="border-b border-line">
                  <td className="py-1.5 capitalize">{cat.replace('_', ' ')}</td>
                  <td className="py-1.5 text-right">Rp {amount.toLocaleString('id-ID')}</td>
                </tr>
              ))}
              <tr className="font-bold border-t-2 border-ink">
                <td className="py-1.5">Total Revenue</td>
                <td className="py-1.5 text-right">Rp {totalRevenue.toLocaleString('id-ID')}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-2 gap-6 mb-6">
          <div className="bg-white rounded-lg border border-line p-6">
            <h2 className="font-semibold text-ink mb-3 text-sm">📤 Accounts Payable</h2>
            <div className="text-sm space-y-1">
              <div className="flex justify-between"><span>Total Invoice Bulan Ini</span><span>Rp {apTotal.toLocaleString('id-ID')}</span></div>
              <div className="flex justify-between font-semibold text-bad"><span>Belum Dibayar</span><span>Rp {apUnpaid.toLocaleString('id-ID')}</span></div>
            </div>
          </div>
          <div className="bg-white rounded-lg border border-line p-6">
            <h2 className="font-semibold text-ink mb-3 text-sm">📥 Accounts Receivable</h2>
            <div className="text-sm space-y-1">
              <div className="flex justify-between"><span>Total Invoice Bulan Ini</span><span>Rp {arTotal.toLocaleString('id-ID')}</span></div>
              <div className="flex justify-between font-semibold text-brass"><span>Belum Tertagih</span><span>Rp {arUnpaid.toLocaleString('id-ID')}</span></div>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-lg border border-line p-6">
          <h2 className="font-semibold text-ink mb-3 text-sm">🏦 Kas Masuk ke General Cashier</h2>
          <div className="text-2xl font-semibold text-good">Rp {cashierTotal.toLocaleString('id-ID')}</div>
        </div>
      </main>
    </div>
  );
}
