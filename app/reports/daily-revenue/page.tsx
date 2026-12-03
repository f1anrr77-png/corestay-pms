import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';

function rp(n: any) { return `Rp ${Math.round(Number(n ?? 0)).toLocaleString('id-ID')}`; }

export default async function DailyRevenueReportPage({ searchParams }: { searchParams: { date?: string } }) {
  const profile = await getProfile();
  const supabase = createClient();
  const date = searchParams?.date || new Date().toISOString().slice(0, 10);
  const yesterday = new Date(date + 'T00:00:00'); yesterday.setDate(yesterday.getDate() - 1);
  const mtdStart = `${date.slice(0, 7)}-01`;

  const { data: todayItems } = await supabase
    .from('folio_items').select('amount, revenue_accounts(department, name)').eq('transaction_date', date);
  const { data: mtdItems } = await supabase
    .from('folio_items').select('amount, revenue_accounts(department, name)').gte('transaction_date', mtdStart).lte('transaction_date', date);

  function groupByDept(rows: any[]) {
    const out: Record<string, number> = {};
    for (const r of rows ?? []) {
      const d = r.revenue_accounts?.department ?? 'Lainnya';
      out[d] = (out[d] || 0) + Number(r.amount);
    }
    return out;
  }

  const todayByDept = groupByDept(todayItems ?? []);
  const mtdByDept = groupByDept(mtdItems ?? []);
  const allDepts = Array.from(new Set([...Object.keys(todayByDept), ...Object.keys(mtdByDept)]));
  const todayTotal = Object.values(todayByDept).reduce((a, b) => a + b, 0);
  const mtdTotal = Object.values(mtdByDept).reduce((a, b) => a + b, 0);

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-3xl">
        <h1 className="font-display text-2xl text-ink mb-1">💹 Daily Revenue Report</h1>
        <p className="text-slate text-sm mb-6">Revenue hari ini per departemen, dibandingkan Month-to-Date</p>

        <form method="get" className="flex gap-2 mb-6">
          <input type="date" name="date" defaultValue={date} className="border border-line rounded px-3 py-2 text-sm" />
          <button className="bg-ink text-white text-sm px-4 py-2 rounded font-semibold">Tampilkan</button>
        </form>

        <div className="bg-white rounded-lg border border-line overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-mist text-slate text-xs uppercase">
              <tr>
                <th className="text-left px-4 py-3">Departemen</th>
                <th className="text-right px-4 py-3">Hari Ini</th>
                <th className="text-right px-4 py-3">Month-to-Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {allDepts.map((d) => (
                <tr key={d}>
                  <td className="px-4 py-3">{d}</td>
                  <td className="px-4 py-3 text-right">{rp(todayByDept[d] || 0)}</td>
                  <td className="px-4 py-3 text-right">{rp(mtdByDept[d] || 0)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-ink font-semibold">
              <tr>
                <td className="px-4 py-3">Total</td>
                <td className="px-4 py-3 text-right text-brass">{rp(todayTotal)}</td>
                <td className="px-4 py-3 text-right text-brass">{rp(mtdTotal)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </main>
    </div>
  );
}
