import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import Link from 'next/link';
import PrintButton from '@/components/PrintButton';

function fmt(n: number) {
  const neg = n < 0;
  const s = Math.round(Math.abs(n)).toLocaleString('id-ID');
  return neg ? `(${s})` : s;
}

export default async function LabaRugiPage({ searchParams }: { searchParams: { start?: string; end?: string } }) {
  const profile = await getProfile();
  const supabase = createClient();

  const now = new Date();
  const defaultStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  const defaultEnd = now.toISOString().slice(0, 10);

  const start = searchParams.start || defaultStart;
  const end = searchParams.end || defaultEnd;

  const { data: accounts } = await supabase.from('gl_accounts').select('*').order('code');
  const { data: entries } = await supabase
    .from('gl_entries')
    .select('gl_account_id, debit, credit')
    .gte('entry_date', start)
    .lte('entry_date', end);

  const balanceMap = new Map<string, number>();
  for (const e of entries ?? []) {
    // Revenue accounts: normal balance = credit. Expense accounts: normal balance = debit.
    const cur = balanceMap.get(e.gl_account_id) ?? 0;
    balanceMap.set(e.gl_account_id, cur + Number(e.credit) - Number(e.debit));
  }

  const revenueAccounts = (accounts ?? []).filter((a: any) => a.account_type === 'revenue');
  const expenseAccounts = (accounts ?? []).filter((a: any) => a.account_type === 'expense');

  const revenueLines = revenueAccounts.map((a: any) => ({ ...a, amount: balanceMap.get(a.id) ?? 0 }));
  const expenseLines = expenseAccounts.map((a: any) => ({ ...a, amount: -(balanceMap.get(a.id) ?? 0) }));

  const totalRevenue = revenueLines.reduce((s, l) => s + l.amount, 0);
  const totalExpense = expenseLines.reduce((s, l) => s + l.amount, 0);
  const netIncome = totalRevenue - totalExpense;

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'finance'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-2xl">
        <div className="flex items-center justify-between mb-4">
          <Link href="/gl" className="text-sm text-slate">← Kembali ke GL</Link>
          <PrintButton />
        </div>

        <div className="text-center mb-6">
          <div className="font-display text-xl text-ink">Laporan Laba Rugi</div>
          <div className="text-xs text-slate">Periode {start} s/d {end}</div>
        </div>

        <form method="get" className="flex gap-2 justify-center mb-6">
          <input type="date" name="start" defaultValue={start} className="border border-line rounded px-2 py-1.5 text-sm" />
          <input type="date" name="end" defaultValue={end} className="border border-line rounded px-2 py-1.5 text-sm" />
          <button className="bg-ink text-white text-sm px-3 py-1.5 rounded font-semibold">Tampilkan</button>
        </form>

        <div className="bg-white rounded-lg border border-line p-6">
          <div className="font-semibold text-ink mb-2">Pendapatan</div>
          <table className="w-full text-sm mb-4">
            <tbody>
              {revenueLines.map((l) => (
                <tr key={l.id} className="border-b border-line">
                  <td className="py-1.5 pl-4">{l.code} — {l.name}</td>
                  <td className="py-1.5 text-right">Rp {fmt(l.amount)}</td>
                </tr>
              ))}
              <tr className="font-semibold border-t border-ink">
                <td className="py-1.5">Total Pendapatan</td>
                <td className="py-1.5 text-right">Rp {fmt(totalRevenue)}</td>
              </tr>
            </tbody>
          </table>

          <div className="font-semibold text-ink mb-2">Beban</div>
          <table className="w-full text-sm mb-4">
            <tbody>
              {expenseLines.map((l) => (
                <tr key={l.id} className="border-b border-line">
                  <td className="py-1.5 pl-4">{l.code} — {l.name}</td>
                  <td className="py-1.5 text-right">Rp {fmt(l.amount)}</td>
                </tr>
              ))}
              <tr className="font-semibold border-t border-ink">
                <td className="py-1.5">Total Beban</td>
                <td className="py-1.5 text-right">Rp {fmt(totalExpense)}</td>
              </tr>
            </tbody>
          </table>

          <table className="w-full text-sm">
            <tbody>
              <tr className={`font-bold text-base border-t-2 border-double border-ink ${netIncome < 0 ? 'text-bad' : 'text-good'}`}>
                <td className="py-2">{netIncome >= 0 ? 'Laba Bersih' : 'Rugi Bersih'}</td>
                <td className="py-2 text-right">Rp {fmt(netIncome)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
