import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';

function rp(n: any) { return `Rp ${Math.round(Number(n ?? 0)).toLocaleString('id-ID')}`; }

export default async function IncomeAnalysisReportPage({ searchParams }: { searchParams: { year?: string; month?: string } }) {
  const profile = await getProfile();
  const supabase = createClient();
  const now = new Date();
  const year = Number(searchParams?.year) || now.getFullYear();
  const month = Number(searchParams?.month) || now.getMonth() + 1;
  const start = `${year}-${String(month).padStart(2, '0')}-01`;
  const end = new Date(year, month, 0).toISOString().slice(0, 10);

  const { data: accounts } = await supabase.from('revenue_accounts').select('*').order('sort_order');
  const { data: items } = await supabase
    .from('folio_items')
    .select('amount, revenue_account_id')
    .gte('transaction_date', start)
    .lte('transaction_date', end);
  const { data: budgets } = await supabase.from('budgets').select('*').eq('year', year).eq('month', month);

  const actualByAccount: Record<string, number> = {};
  for (const it of items ?? []) actualByAccount[it.revenue_account_id] = (actualByAccount[it.revenue_account_id] || 0) + Number(it.amount);

  const budgetByCode: Record<string, number> = {};
  for (const b of budgets ?? []) budgetByCode[b.metric_code] = Number(b.monthly_budget);

  const rows = (accounts ?? []).map((a: any) => {
    const actual = actualByAccount[a.id] || 0;
    const budget = budgetByCode[a.code] || 0;
    const variance = actual - budget;
    const variancePct = budget > 0 ? (variance / budget) * 100 : (actual > 0 ? 100 : 0);
    return { ...a, actual, budget, variance, variancePct };
  }).filter((r: any) => r.actual !== 0 || r.budget !== 0);

  const totalActual = rows.reduce((s, r) => s + r.actual, 0);
  const totalBudget = rows.reduce((s, r) => s + r.budget, 0);
  const monthNames = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-4xl">
        <h1 className="font-display text-2xl text-ink mb-1">📈 Income Analysis Report</h1>
        <p className="text-slate text-sm mb-6">Perbandingan revenue aktual vs budget per akun revenue</p>

        <form method="get" className="flex gap-2 mb-6">
          <select name="month" defaultValue={month} className="border border-line rounded px-3 py-2 text-sm">
            {monthNames.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
          </select>
          <input type="number" name="year" defaultValue={year} className="border border-line rounded px-3 py-2 text-sm w-24" />
          <button className="bg-ink text-white text-sm px-4 py-2 rounded font-semibold">Tampilkan</button>
        </form>

        <div className="bg-white rounded-lg border border-line overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-mist text-slate text-xs uppercase">
              <tr>
                <th className="text-left px-4 py-3">Akun Revenue</th>
                <th className="text-right px-4 py-3">Aktual</th>
                <th className="text-right px-4 py-3">Budget</th>
                <th className="text-right px-4 py-3">Variance</th>
                <th className="text-right px-4 py-3">%</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r: any) => (
                <tr key={r.id}>
                  <td className="px-4 py-3">{r.name} <span className="text-xs text-slate">({r.department})</span></td>
                  <td className="px-4 py-3 text-right">{rp(r.actual)}</td>
                  <td className="px-4 py-3 text-right">{rp(r.budget)}</td>
                  <td className={`px-4 py-3 text-right font-medium ${r.variance >= 0 ? 'text-good' : 'text-bad'}`}>{r.variance >= 0 ? '+' : ''}{rp(r.variance)}</td>
                  <td className={`px-4 py-3 text-right font-medium ${r.variance >= 0 ? 'text-good' : 'text-bad'}`}>{r.variancePct.toFixed(1)}%</td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-slate text-sm">Belum ada data aktual/budget di bulan ini.</td></tr>
              )}
            </tbody>
            <tfoot className="border-t-2 border-ink font-semibold">
              <tr>
                <td className="px-4 py-3">Total</td>
                <td className="px-4 py-3 text-right">{rp(totalActual)}</td>
                <td className="px-4 py-3 text-right">{rp(totalBudget)}</td>
                <td className={`px-4 py-3 text-right ${totalActual - totalBudget >= 0 ? 'text-good' : 'text-bad'}`}>{rp(totalActual - totalBudget)}</td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </main>
    </div>
  );
}
