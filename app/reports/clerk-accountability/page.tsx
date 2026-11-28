import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';

function rp(n: any) {
  return `Rp ${Math.round(Number(n ?? 0)).toLocaleString('id-ID')}`;
}
const METHOD_META: Record<string, string> = {
  cash: '💵 Cash', card: '💳 Kartu', bank_transfer: '🏦 Transfer',
  city_ledger: '📇 City Ledger', ewallet: '📱 E-Wallet', qris: '📷 QRIS'
};

export default async function ClerkAccountabilityPage({ searchParams }: { searchParams: { start?: string; end?: string } }) {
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

  type Row = { id: string; name: string; total: number; count: number; byMethod: Record<string, number> };
  const byClerk = new Map<string, Row>();
  for (const p of (payments ?? []) as any[]) {
    const id = p.received_by ?? 'unknown';
    if (!byClerk.has(id)) byClerk.set(id, { id, name: p.profiles?.full_name ?? 'Tidak diketahui', total: 0, count: 0, byMethod: {} });
    const row = byClerk.get(id)!;
    row.total += Number(p.amount);
    row.count += 1;
    row.byMethod[p.method] = (row.byMethod[p.method] || 0) + Number(p.amount);
  }
  const clerks = Array.from(byClerk.values()).sort((a, b) => b.total - a.total);
  const grandTotal = clerks.reduce((s, c) => s + c.total, 0);

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-4xl">
        <h1 className="font-display text-2xl text-ink mb-1">🧑‍💼 Clerk Accountability Report</h1>
        <p className="text-slate text-sm mb-6">Pertanggungjawaban penerimaan kas per petugas kasir, lintas shift, pada periode terpilih.</p>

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

        <div className="bg-white rounded-lg border border-line p-4 mb-6 inline-block">
          <div className="text-xs text-slate uppercase font-semibold">Total Diterima Semua Petugas</div>
          <div className="text-2xl font-display text-brass mt-1">{rp(grandTotal)}</div>
        </div>

        <div className="space-y-4">
          {clerks.map((c) => (
            <div key={c.id} className="bg-white rounded-lg border border-line overflow-hidden">
              <div className="px-4 py-3 font-semibold text-sm text-ink bg-mist flex justify-between">
                <span>👤 {c.name}</span>
                <span className="text-xs text-slate font-normal">{c.count} transaksi</span>
              </div>
              <table className="w-full text-sm">
                <tbody>
                  {Object.entries(c.byMethod).sort((a, b) => b[1] - a[1]).map(([m, amt]) => (
                    <tr key={m} className="border-t border-line">
                      <td className="px-4 py-1.5 text-slate">{METHOD_META[m] ?? m}</td>
                      <td className="px-4 py-1.5 text-right">{rp(amt)}</td>
                    </tr>
                  ))}
                  <tr className="border-t-2 border-ink font-bold">
                    <td className="px-4 py-2">TOTAL</td>
                    <td className="px-4 py-2 text-right">{rp(c.total)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          ))}
          {clerks.length === 0 && (
            <div className="bg-white rounded-lg border border-line p-8 text-center text-slate text-sm">Tidak ada penerimaan kas pada periode ini.</div>
          )}
        </div>
      </main>
    </div>
  );
}
