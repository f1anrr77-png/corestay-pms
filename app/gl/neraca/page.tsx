import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import Link from 'next/link';
import PrintButton from '@/components/PrintButton';

function fmt(n: number) {
  const neg = n < 0;
  const s = Math.round(Math.abs(n)).toLocaleString('id-ID');
  return neg ? `(${s})` : s;
}

export default async function NeracaPage({ searchParams }: { searchParams: { asof?: string } }) {
  const profile = await getProfile();
  const supabase = createClient();

  const asOf = searchParams.asof || new Date().toISOString().slice(0, 10);

  const { data: accounts } = await supabase.from('gl_accounts').select('*').order('code');
  const { data: entries } = await supabase
    .from('gl_entries')
    .select('gl_account_id, debit, credit')
    .lte('entry_date', asOf);

  const balanceMap = new Map<string, { debit: number; credit: number }>();
  for (const e of entries ?? []) {
    const cur = balanceMap.get(e.gl_account_id) ?? { debit: 0, credit: 0 };
    cur.debit += Number(e.debit);
    cur.credit += Number(e.credit);
    balanceMap.set(e.gl_account_id, cur);
  }

  function normalBalance(account: any) {
    const bal = balanceMap.get(account.id) ?? { debit: 0, credit: 0 };
    // Asset & Expense: normal debit balance. Liability/Equity/Revenue: normal credit balance.
    if (account.account_type === 'asset') return bal.debit - bal.credit;
    return bal.credit - bal.debit;
  }

  const assets = (accounts ?? []).filter((a: any) => a.account_type === 'asset').map((a: any) => ({ ...a, amount: normalBalance(a) }));
  const liabilities = (accounts ?? []).filter((a: any) => a.account_type === 'liability').map((a: any) => ({ ...a, amount: normalBalance(a) }));
  const equityAccounts = (accounts ?? []).filter((a: any) => a.account_type === 'equity').map((a: any) => ({ ...a, amount: normalBalance(a) }));

  // Current period earnings = Revenue - Expense, all-time up to asOf (simplified: books not formally closed)
  const revenueTotal = (accounts ?? [])
    .filter((a: any) => a.account_type === 'revenue')
    .reduce((s: number, a: any) => s + normalBalance(a), 0);
  const expenseTotal = (accounts ?? [])
    .filter((a: any) => a.account_type === 'expense')
    .reduce((s: number, a: any) => s + (balanceMap.get(a.id)?.debit ?? 0) - (balanceMap.get(a.id)?.credit ?? 0), 0);
  const currentEarnings = revenueTotal - expenseTotal;

  const totalAssets = assets.reduce((s, a) => s + a.amount, 0);
  const totalLiabilities = liabilities.reduce((s, a) => s + a.amount, 0);
  const totalEquityRecorded = equityAccounts.reduce((s, a) => s + a.amount, 0);
  const totalEquity = totalEquityRecorded + currentEarnings;
  const totalLiabilitiesEquity = totalLiabilities + totalEquity;
  const isBalanced = Math.abs(totalAssets - totalLiabilitiesEquity) < 1;

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'finance'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-3xl">
        <div className="flex items-center justify-between mb-4">
          <Link href="/gl" className="text-sm text-slate">← Kembali ke GL</Link>
          <PrintButton />
        </div>

        <div className="text-center mb-6">
          <div className="font-display text-xl text-ink">Neraca (Balance Sheet)</div>
          <div className="text-xs text-slate">Per tanggal {asOf}</div>
        </div>

        <form method="get" className="flex gap-2 justify-center mb-6">
          <input type="date" name="asof" defaultValue={asOf} className="border border-line rounded px-2 py-1.5 text-sm" />
          <button className="bg-ink text-white text-sm px-3 py-1.5 rounded font-semibold">Tampilkan</button>
        </form>

        {!isBalanced && (
          <div className="bg-amber-50 border border-amber-300 text-amber-800 text-sm rounded p-3 mb-4">
            ⚠️ Neraca belum balance (selisih Rp {fmt(totalAssets - totalLiabilitiesEquity)}). Cek kembali jurnal yang sudah diposting.
          </div>
        )}

        <div className="grid grid-cols-2 gap-6">
          <div className="bg-white rounded-lg border border-line p-6">
            <div className="font-semibold text-ink mb-3">Aset</div>
            <table className="w-full text-sm">
              <tbody>
                {assets.map((a) => (
                  <tr key={a.id} className="border-b border-line">
                    <td className="py-1.5">{a.code} — {a.name}</td>
                    <td className="py-1.5 text-right">Rp {fmt(a.amount)}</td>
                  </tr>
                ))}
                <tr className="font-bold border-t-2 border-ink">
                  <td className="py-1.5">Total Aset</td>
                  <td className="py-1.5 text-right">Rp {fmt(totalAssets)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="bg-white rounded-lg border border-line p-6">
            <div className="font-semibold text-ink mb-3">Liabilitas</div>
            <table className="w-full text-sm mb-4">
              <tbody>
                {liabilities.map((a) => (
                  <tr key={a.id} className="border-b border-line">
                    <td className="py-1.5">{a.code} — {a.name}</td>
                    <td className="py-1.5 text-right">Rp {fmt(a.amount)}</td>
                  </tr>
                ))}
                <tr className="font-semibold border-t border-ink">
                  <td className="py-1.5">Total Liabilitas</td>
                  <td className="py-1.5 text-right">Rp {fmt(totalLiabilities)}</td>
                </tr>
              </tbody>
            </table>

            <div className="font-semibold text-ink mb-3">Ekuitas</div>
            <table className="w-full text-sm">
              <tbody>
                {equityAccounts.map((a) => (
                  <tr key={a.id} className="border-b border-line">
                    <td className="py-1.5">{a.code} — {a.name}</td>
                    <td className="py-1.5 text-right">Rp {fmt(a.amount)}</td>
                  </tr>
                ))}
                <tr className="border-b border-line">
                  <td className="py-1.5">Laba/Rugi Berjalan</td>
                  <td className="py-1.5 text-right">Rp {fmt(currentEarnings)}</td>
                </tr>
                <tr className="font-semibold border-t border-ink">
                  <td className="py-1.5">Total Ekuitas</td>
                  <td className="py-1.5 text-right">Rp {fmt(totalEquity)}</td>
                </tr>
                <tr className="font-bold border-t-2 border-double border-ink">
                  <td className="py-1.5">Total Liabilitas + Ekuitas</td>
                  <td className="py-1.5 text-right">Rp {fmt(totalLiabilitiesEquity)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </main>
    </div>
  );
}
