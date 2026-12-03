import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';

function rp(n: any) { return `Rp ${Math.round(Number(n ?? 0)).toLocaleString('id-ID')}`; }

export default async function ClerkAccountabilityReportPage({ searchParams }: { searchParams: { start?: string; end?: string } }) {
  const profile = await getProfile();
  const supabase = createClient();
  const today = new Date().toISOString().slice(0, 10);
  const start = searchParams?.start || today;
  const end = searchParams?.end || today;

  const { data: payments } = await supabase
    .from('payments')
    .select('amount, method, received_by, profiles(full_name)')
    .gte('transaction_date', start)
    .lte('transaction_date', end);

  const { data: shifts } = await supabase
    .from('shifts')
    .select('cashier_id, opening_cash, closing_cash, status, profiles(full_name)')
    .gte('opened_at', start)
    .lte('opened_at', end + 'T23:59:59');

  type ClerkTotal = { name: string; byMethod: Record<string, number>; total: number; shiftsCount: number; variance: number };
  const byClerk: Record<string, ClerkTotal> = {};

  for (const p of payments ?? []) {
    const id = p.received_by ?? 'unknown';
    const name = (p as any).profiles?.full_name ?? 'Tidak diketahui';
    if (!byClerk[id]) byClerk[id] = { name, byMethod: {}, total: 0, shiftsCount: 0, variance: 0 };
    byClerk[id].byMethod[p.method] = (byClerk[id].byMethod[p.method] || 0) + Number(p.amount);
    byClerk[id].total += Number(p.amount);
  }

  for (const s of shifts ?? []) {
    const id = s.cashier_id;
    const name = (s as any).profiles?.full_name ?? 'Tidak diketahui';
    if (!byClerk[id]) byClerk[id] = { name, byMethod: {}, total: 0, shiftsCount: 0, variance: 0 };
    byClerk[id].shiftsCount += 1;
  }

  const clerks = Object.values(byClerk).sort((a, b) => b.total - a.total);

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-4xl">
        <h1 className="font-display text-2xl text-ink mb-1">🧑‍💼 Clerk Accountability Report</h1>
        <p className="text-slate text-sm mb-6">Pertanggungjawaban kas per kasir/petugas — untuk rekonsiliasi & audit internal</p>

        <form method="get" className="flex gap-2 mb-6">
          <input type="date" name="start" defaultValue={start} className="border border-line rounded px-3 py-2 text-sm" />
          <input type="date" name="end" defaultValue={end} className="border border-line rounded px-3 py-2 text-sm" />
          <button className="bg-ink text-white text-sm px-4 py-2 rounded font-semibold">Tampilkan</button>
        </form>

        {clerks.map((c, idx) => (
          <div key={idx} className="bg-white rounded-lg border border-line p-5 mb-4">
            <div className="flex justify-between items-center mb-3">
              <h2 className="font-semibold text-ink">{c.name}</h2>
              <span className="text-xs text-slate">{c.shiftsCount} shift</span>
            </div>
            <table className="w-full text-xs mb-2">
              <tbody className="divide-y divide-line">
                {Object.entries(c.byMethod).map(([m, amt]) => (
                  <tr key={m}><td className="py-1.5 capitalize text-slate">{m.replace('_', ' ')}</td><td className="py-1.5 text-right font-medium">{rp(amt)}</td></tr>
                ))}
              </tbody>
            </table>
            <div className="border-t border-line pt-2 flex justify-between text-sm font-semibold">
              <span>Total Diterima</span><span className="text-brass">{rp(c.total)}</span>
            </div>
          </div>
        ))}

        {clerks.length === 0 && (
          <div className="bg-white rounded-lg border border-line p-8 text-center text-slate text-sm">Tidak ada transaksi di rentang ini.</div>
        )}

        <p className="text-xs text-slate mt-2">
          Catatan: rekonsiliasi selisih kas fisik per shift (expected vs actual) ada di menu <b>FO Cash Report</b> per shift individual.
        </p>
      </main>
    </div>
  );
}
