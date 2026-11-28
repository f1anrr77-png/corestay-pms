import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import Link from 'next/link';
import { recordHandover } from './actions';

export default async function GeneralCashierPage() {
  const profile = await getProfile();
  const supabase = createClient();
  const today = new Date().toISOString().slice(0, 10);

  const { data: closedShifts } = await supabase
    .from('shifts')
    .select('*, profiles(full_name)')
    .eq('status', 'closed')
    .order('closed_at', { ascending: false });

  const { data: handovers } = await supabase
    .from('general_cashier_log')
    .select('*, shifts(shift_name), profiles(full_name)')
    .order('created_at', { ascending: false });

  const handedOverShiftIds = new Set((handovers ?? []).map((h: any) => h.shift_id));
  const pendingShifts = (closedShifts ?? []).filter((s: any) => !handedOverShiftIds.has(s.id));

  const totalInSafe = (handovers ?? []).reduce((s: number, h: any) => s + Number(h.amount_received), 0);

  // Ringkasan Income Harian — otomatis dihitung dari payments hari ini (semua metode),
  // tidak perlu input manual. Ini memberi gambaran total penerimaan real-time sebelum
  // proses setoran fisik shift selesai.
  const { data: todayPayments } = await supabase
    .from('payments')
    .select('amount, method')
    .gte('created_at', `${today}T00:00:00`)
    .lt('created_at', `${today}T23:59:59`);

  const byMethod: Record<string, number> = {};
  for (const p of todayPayments ?? []) byMethod[p.method] = (byMethod[p.method] || 0) + Number(p.amount);
  const totalToday = Object.values(byMethod).reduce((a, b) => a + b, 0);

  const methodLabel: Record<string, string> = {
    cash: '💵 Cash', card: '💳 Kartu', bank_transfer: '🏦 Transfer', city_ledger: '📇 City Ledger', ewallet: '📱 E-Wallet', qris: '📷 QRIS'
  };

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'finance'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-3xl">
        <div className="flex items-center justify-between mb-1">
          <h1 className="font-display text-2xl text-ink">🏦 General Cashier</h1>
          <Link href="/general-cashier/print" className="text-sm font-semibold border border-line rounded px-3 py-1.5 text-ink">
            🖨️ Print Preview / PDF
          </Link>
        </div>
        <p className="text-slate text-sm mb-6">Konsolidasi kas dari semua shift ke brankas utama</p>

        <div className="grid grid-cols-2 gap-6 mb-6">
          <div className="bg-white rounded-lg border border-line p-5">
            <div className="text-xs text-slate">Total Kas di Brankas Utama</div>
            <div className="text-2xl font-semibold text-good">Rp {totalInSafe.toLocaleString('id-ID')}</div>
          </div>
          <div className="bg-white rounded-lg border border-line p-5">
            <div className="text-xs text-slate mb-1">💰 Ringkasan Income Hari Ini (otomatis, semua shift)</div>
            <div className="text-2xl font-semibold text-ink mb-2">Rp {totalToday.toLocaleString('id-ID')}</div>
            <div className="text-[11px] text-slate space-y-0.5">
              {Object.entries(byMethod).map(([m, amt]) => (
                <div key={m} className="flex justify-between"><span>{methodLabel[m] ?? m}</span><span>Rp {amt.toLocaleString('id-ID')}</span></div>
              ))}
            </div>
          </div>
        </div>

        {pendingShifts.length > 0 && (
          <div className="bg-white rounded-lg border border-line p-6 mb-6">
            <h2 className="font-semibold text-ink mb-3">Shift Belum Disetor</h2>
            <div className="space-y-3">
              {pendingShifts.map((s: any) => (
                <form key={s.id} action={recordHandover} className="flex items-end gap-3 bg-mist p-3 rounded">
                  <input type="hidden" name="shift_id" value={s.id} />
                  <div className="flex-1 text-sm">
                    <div className="font-medium text-ink">{s.shift_name} — {s.profiles?.full_name}</div>
                    <div className="text-xs text-slate">Kas fisik akhir: Rp {Number(s.closing_cash).toLocaleString('id-ID')}</div>
                  </div>
                  <div>
                    <label className="block text-xs text-slate mb-1">Jumlah Diterima (Rp)</label>
                    <input type="number" name="amount_received" defaultValue={s.closing_cash} required className="border border-line rounded px-2 py-1.5 text-sm w-40" />
                  </div>
                  <button className="text-xs font-semibold bg-ink text-white px-3 py-2 rounded">Terima Setoran</button>
                </form>
              ))}
            </div>
            <p className="text-[11px] text-slate mt-3">
              Setoran tetap perlu dikonfirmasi manual di sini (bukan otomatis) — ini kontrol internal standar,
              memastikan kas fisik benar-benar diserahterimakan &amp; dihitung ulang oleh General Cashier.
            </p>
          </div>
        )}

        <h2 className="font-semibold text-ink mb-3">Riwayat Setoran</h2>
        <div className="bg-white rounded-lg border border-line divide-y divide-line">
          {handovers?.map((h: any) => (
            <div key={h.id} className="px-4 py-3 flex justify-between text-sm">
              <div>
                <div className="font-medium text-ink">{h.shifts?.shift_name}</div>
                <div className="text-xs text-slate">Diterima oleh {h.profiles?.full_name} · {new Date(h.created_at).toLocaleString('id-ID')}</div>
              </div>
              <div className="font-semibold">Rp {Number(h.amount_received).toLocaleString('id-ID')}</div>
            </div>
          ))}
          {(!handovers || handovers.length === 0) && (
            <div className="px-4 py-8 text-center text-sm text-slate">Belum ada setoran.</div>
          )}
        </div>
      </main>
    </div>
  );
}
