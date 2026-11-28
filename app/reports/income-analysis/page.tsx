import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';

function rp(n: any) {
  return `Rp ${Math.round(Number(n ?? 0)).toLocaleString('id-ID')}`;
}
const CATEGORY_LABEL: Record<string, string> = {
  room: 'Room', food: 'Food', beverage: 'Beverage', fb_sundry: 'F&B Sundry', other_sundry: 'Other Sundry'
};

export default async function IncomeAnalysisPage({ searchParams }: { searchParams: { start?: string; end?: string } }) {
  const profile = await getProfile();
  const supabase = createClient();

  const today = new Date().toISOString().slice(0, 10);
  const start = searchParams?.start || today;
  const end = searchParams?.end || today;

  const { data: rows } = await supabase
    .from('folio_items')
    .select('amount, revenue_accounts(id, name, category, department)')
    .gte('transaction_date', start)
    .lte('transaction_date', end);

  type Line = { id: string; name: string; category: string; department: string; amount: number };
  const byAccount = new Map<string, Line>();
  for (const r of rows ?? []) {
    const acc = (r as any).revenue_accounts;
    if (!acc) continue;
    if (!byAccount.has(acc.id)) byAccount.set(acc.id, { id: acc.id, name: acc.name, category: acc.category, department: acc.department, amount: 0 });
    byAccount.get(acc.id)!.amount += Number(r.amount);
  }
  const lines = Array.from(byAccount.values()).sort((a, b) => b.amount - a.amount);
  const grandTotal = lines.reduce((s, l) => s + l.amount, 0);
  const share = (n: number) => (grandTotal > 0 ? (n / grandTotal) * 100 : 0);

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-4xl">
        <h1 className="font-display text-2xl text-ink mb-1">📈 Income Analysis Report</h1>
        <p className="text-slate text-sm mb-6">Kontribusi tiap sumber pendapatan (revenue account) terhadap total revenue pada periode terpilih.</p>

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

        <div className="bg-white rounded-lg border border-line overflow-hidden">
          <div className="px-4 py-3 font-semibold text-sm text-ink bg-mist">Kontribusi per Revenue Account — {start} s/d {end}</div>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs uppercase text-slate">
                <th className="text-left px-4 py-2">Revenue Account</th>
                <th className="text-left px-4 py-2">Kategori</th>
                <th className="text-left px-4 py-2">Departemen</th>
                <th className="text-right px-4 py-2">Jumlah (Nett)</th>
                <th className="text-right px-4 py-2">% Kontribusi</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.id} className="border-t border-line">
                  <td className="px-4 py-2 font-medium">{l.name}</td>
                  <td className="px-4 py-2 text-slate">{CATEGORY_LABEL[l.category] ?? l.category}</td>
                  <td className="px-4 py-2 text-slate">{l.department}</td>
                  <td className="px-4 py-2 text-right">{rp(l.amount)}</td>
                  <td className="px-4 py-2 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <div className="w-16 h-1.5 bg-line rounded overflow-hidden">
                        <div className="h-full bg-brass" style={{ width: `${share(l.amount)}%` }} />
                      </div>
                      <span className="w-12 text-right">{share(l.amount).toFixed(1)}%</span>
                    </div>
                  </td>
                </tr>
              ))}
              {lines.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-6 text-center text-slate text-xs">Tidak ada transaksi pada periode ini.</td></tr>
              )}
            </tbody>
            {lines.length > 0 && (
              <tfoot>
                <tr className="border-t-2 border-ink font-bold">
                  <td className="px-4 py-2" colSpan={3}>GRAND TOTAL</td>
                  <td className="px-4 py-2 text-right">{rp(grandTotal)}</td>
                  <td className="px-4 py-2 text-right">100.0%</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </main>
    </div>
  );
}
