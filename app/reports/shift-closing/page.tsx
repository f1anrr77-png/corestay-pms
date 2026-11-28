import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';

function fmt(n: number) {
  return Math.round(n).toLocaleString('id-ID');
}

const METHOD_META: Record<string, { label: string; icon: string }> = {
  cash: { label: 'Cash', icon: '💵' },
  card: { label: 'Kartu', icon: '💳' },
  bank_transfer: { label: 'Transfer Bank', icon: '🏦' },
  city_ledger: { label: 'City Ledger', icon: '📇' },
  ewallet: { label: 'E-Wallet', icon: '📱' },
  qris: { label: 'QRIS', icon: '📷' }
};

export default async function FOCashReportPage({ searchParams }: { searchParams: { shift?: string } }) {
  const profile = await getProfile();
  const supabase = createClient();

  const { data: allShifts } = await supabase
    .from('shifts')
    .select('*, profiles(full_name)')
    .order('opened_at', { ascending: false })
    .limit(40);

  const selectedId = searchParams.shift || allShifts?.[0]?.id;
  const shift = allShifts?.find((s: any) => s.id === selectedId);

  const { data: payments } = shift
    ? await supabase
        .from('payments')
        .select('*, reservations(rooms(room_number), guests(full_name))')
        .eq('shift_id', shift.id)
        .order('created_at')
    : { data: [] };

  const byMethod: Record<string, number> = {};
  for (const p of payments ?? []) byMethod[p.method] = (byMethod[p.method] || 0) + Number(p.amount);

  const totalCollected = Object.values(byMethod).reduce((a, b) => a + b, 0);
  const cashCollected = byMethod['cash'] || 0;
  const nonCashCollected = totalCollected - cashCollected;

  const expectedCash = (shift ? Number(shift.opening_cash) : 0) + cashCollected;
  const actualCash = shift?.status === 'closed' ? Number(shift.closing_cash) : null;
  const variance = actualCash !== null ? actualCash - expectedCash : null;

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-3xl">
        <h1 className="font-display text-2xl text-ink mb-1">🧾 FO Cash Report</h1>
        <p className="text-slate text-sm mb-6">Ringkasan lengkap transaksi & rekonsiliasi kas per shift</p>

        <form method="get" className="mb-6">
          <select
            name="shift"
            defaultValue={selectedId}
            onChange={(e) => e.target.form?.submit()}
            className="border border-line rounded px-3 py-2 text-sm w-full"
          >
            {allShifts?.map((s: any) => (
              <option key={s.id} value={s.id}>
                {s.status === 'open' ? '🟢 ' : ''}{s.shift_name} — {s.profiles?.full_name} — {new Date(s.opened_at).toLocaleDateString('id-ID')} {s.status === 'open' ? '(sedang berjalan)' : ''}
              </option>
            ))}
          </select>
        </form>

        {!shift ? (
          <div className="bg-white rounded-lg border border-line p-6 text-center text-slate text-sm">Belum ada shift.</div>
        ) : (
          <>
            {/* HEADER */}
            <div className="bg-white rounded-lg border border-line p-5 mb-6">
              <div className="flex justify-between items-start">
                <div>
                  <div className="font-semibold text-ink text-lg">{shift.shift_name}</div>
                  <div className="text-xs text-slate">Kasir: {shift.profiles?.full_name}</div>
                  <div className="text-xs text-slate">
                    Buka: {new Date(shift.opened_at).toLocaleString('id-ID')}
                    {shift.closed_at && ` · Tutup: ${new Date(shift.closed_at).toLocaleString('id-ID')}`}
                  </div>
                </div>
                <span className={`text-xs font-semibold px-2 py-1 rounded ${shift.status === 'open' ? 'bg-green-100 text-good' : 'bg-gray-100 text-slate'}`}>
                  {shift.status === 'open' ? 'SEDANG BERJALAN' : 'DITUTUP'}
                </span>
              </div>
            </div>

            {/* SUMMARY BY METHOD */}
            <div className="bg-white rounded-lg border border-line p-5 mb-6">
              <h2 className="font-semibold text-ink mb-3 text-sm">Ringkasan per Metode Pembayaran</h2>
              <table className="w-full text-sm">
                <tbody>
                  {Object.entries(METHOD_META).map(([key, meta]) => (
                    <tr key={key} className="border-b border-line">
                      <td className="py-1.5">{meta.icon} {meta.label}</td>
                      <td className="py-1.5 text-right">{byMethod[key] ? `Rp ${fmt(byMethod[key])}` : '—'}</td>
                    </tr>
                  ))}
                  <tr className="border-b border-line font-medium text-slate text-xs">
                    <td className="py-1.5">Subtotal Non-Cash</td>
                    <td className="py-1.5 text-right">Rp {fmt(nonCashCollected)}</td>
                  </tr>
                  <tr className="font-bold border-t-2 border-ink">
                    <td className="py-2">Total Penerimaan</td>
                    <td className="py-2 text-right">Rp {fmt(totalCollected)}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* CASH RECONCILIATION */}
            <div className="bg-mist rounded-lg border border-line p-5 mb-6">
              <h2 className="font-semibold text-ink mb-3 text-sm">Rekonsiliasi Kas Fisik</h2>
              <table className="w-full text-sm">
                <tbody>
                  <tr><td className="py-1">Modal Awal (Opening Cash)</td><td className="py-1 text-right">Rp {fmt(Number(shift.opening_cash))}</td></tr>
                  <tr><td className="py-1">+ Penerimaan Cash</td><td className="py-1 text-right">Rp {fmt(cashCollected)}</td></tr>
                  <tr className="font-semibold border-t border-line"><td className="py-1">= Kas Seharusnya</td><td className="py-1 text-right">Rp {fmt(expectedCash)}</td></tr>
                  {actualCash !== null ? (
                    <>
                      <tr><td className="py-1">Kas Fisik Aktual (dihitung saat tutup)</td><td className="py-1 text-right">Rp {fmt(actualCash)}</td></tr>
                      <tr className={`font-bold border-t border-ink ${variance === 0 ? 'text-good' : variance! < 0 ? 'text-bad' : 'text-brass'}`}>
                        <td className="py-2">Selisih</td>
                        <td className="py-2 text-right">
                          {variance === 0 ? 'Balance ✓' : `Rp ${fmt(Math.abs(variance!))} ${variance! < 0 ? '(Kurang)' : '(Lebih)'}`}
                        </td>
                      </tr>
                    </>
                  ) : (
                    <tr><td className="py-1 text-xs text-slate" colSpan={2}>Shift masih berjalan — rekonsiliasi final tersedia setelah shift ditutup.</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* DETAILED TRANSACTION LIST */}
            <div className="bg-white rounded-lg border border-line overflow-hidden">
              <div className="px-4 py-3 font-semibold text-sm text-ink bg-mist">Detail Transaksi ({payments?.length ?? 0})</div>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs uppercase text-slate">
                    <th className="text-left px-4 py-2">Waktu</th>
                    <th className="text-left px-4 py-2">Tamu / Kamar</th>
                    <th className="text-left px-4 py-2">Metode</th>
                    <th className="text-right px-4 py-2">Jumlah</th>
                  </tr>
                </thead>
                <tbody>
                  {payments?.map((p: any) => (
                    <tr key={p.id} className="border-t border-line">
                      <td className="px-4 py-2">{new Date(p.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</td>
                      <td className="px-4 py-2">
                        {p.reservations ? `${p.reservations.rooms?.room_number} — ${p.reservations.guests?.full_name}` : '(Tanpa reservasi)'}
                      </td>
                      <td className="px-4 py-2">{METHOD_META[p.method]?.icon} {METHOD_META[p.method]?.label ?? p.method}</td>
                      <td className="px-4 py-2 text-right">Rp {fmt(Number(p.amount))}</td>
                    </tr>
                  ))}
                  {(!payments || payments.length === 0) && (
                    <tr><td colSpan={4} className="px-4 py-6 text-center text-slate text-sm">Belum ada transaksi di shift ini.</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            {shift.notes && (
              <p className="text-xs text-slate mt-3">Catatan penutupan shift: {shift.notes}</p>
            )}
          </>
        )}
      </main>
    </div>
  );
}
