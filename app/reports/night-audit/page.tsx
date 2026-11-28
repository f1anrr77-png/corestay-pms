import { getProfile, createClient } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import { getNightAuditReport, type ReportLine } from '@/lib/nightAuditReport';
import { saveNightAuditStats, postRoomRevenueForDate, closeNightAuditToGL } from './actions';

function fmt(n: number) {
  const rounded = Math.round(n);
  const neg = rounded < 0;
  const s = Math.abs(rounded).toLocaleString('id-ID');
  return neg ? `(${s})` : s;
}
function fmtPct(n: number) {
  const neg = n < 0;
  const s = Math.abs(n).toFixed(2);
  return neg ? `(${s})` : s;
}

function Row({ line }: { line: ReportLine }) {
  return (
    <tr className={line.isSectionTotal ? 'section-total' : ''}>
      <td>{line.label}</td>
      <td>{fmt(line.todayActual)}</td>
      <td>{fmt(line.todayBudget)}</td>
      <td>{fmt(line.mtdActual)}</td>
      <td>{fmt(line.mtdBudget)}</td>
      <td className={line.varianceVsBudget < 0 ? 'neg' : line.varianceVsBudget > 0 ? 'pos' : ''}>
        {fmt(line.varianceVsBudget)}
      </td>
      <td>{fmt(line.lastYearActual)}</td>
      <td className={line.varianceVsLastYear < 0 ? 'neg' : line.varianceVsLastYear > 0 ? 'pos' : ''}>
        {fmt(line.varianceVsLastYear)}
      </td>
      <td className={line.varianceVsLastYearPct < 0 ? 'neg' : line.varianceVsLastYearPct > 0 ? 'pos' : ''}>
        {fmtPct(line.varianceVsLastYearPct)}
      </td>
    </tr>
  );
}

export default async function NightAuditReportPage({ searchParams }: { searchParams: { date?: string } }) {
  const profile = await getProfile();
  const date = searchParams.date || new Date().toISOString().slice(0, 10);
  const report = await getNightAuditReport(date);

  const supabase = createClient();
  const { data: existingStats } = await supabase.from('night_audit_stats').select('*').eq('stat_date', date).maybeSingle();

  // Guest In-House: everyone checked-in whose stay covers this date
  const { data: guestsInHouse } = await supabase
    .from('reservations')
    .select('id, room_rate, check_in_date, check_out_date, rooms(room_number), guests(full_name)')
    .eq('status', 'checked_in')
    .lte('check_in_date', date)
    .gt('check_out_date', date)
    .order('check_in_date');

  // FO Cash: all payments recorded on this date, across all shifts, by method
  const nextDay = new Date(date + 'T00:00:00');
  nextDay.setDate(nextDay.getDate() + 1);
  const { data: dayPayments } = await supabase
    .from('payments')
    .select('*, shifts(shift_name, profiles(full_name))')
    .gte('created_at', `${date}T00:00:00`)
    .lt('created_at', nextDay.toISOString().slice(0, 10) + 'T00:00:00');

  const foByMethod: Record<string, number> = {};
  for (const p of dayPayments ?? []) foByMethod[p.method] = (foByMethod[p.method] || 0) + Number(p.amount);
  const foTotal = Object.values(foByMethod).reduce((a, b) => a + b, 0);

  // Detailed transaction list: every folio charge posted on this date
  const { data: dayTransactions } = await supabase
    .from('folio_items')
    .select('*, revenue_accounts(name, department), reservations(rooms(room_number), guests(full_name))')
    .eq('transaction_date', date)
    .order('created_at');

  const METHOD_META: Record<string, { label: string; icon: string }> = {
    cash: { label: 'Cash', icon: '💵' },
    card: { label: 'Kartu', icon: '💳' },
    bank_transfer: { label: 'Transfer Bank', icon: '🏦' },
    city_ledger: { label: 'City Ledger', icon: '📇' },
    ewallet: { label: 'E-Wallet', icon: '📱' },
    qris: { label: 'QRIS', icon: '📷' }
  };

  const action = saveNightAuditStats.bind(null, date);
  const postRoomAction = postRoomRevenueForDate.bind(null, date);
  const closeToGLAction = closeNightAuditToGL.bind(null, date);

  const statFields: [string, string][] = [
    ['available_room', 'Available Room'],
    ['rooms_occupied', 'Rooms Occupied'],
    ['complimentary_rooms', 'Complimentary Rooms'],
    ['day_use_room', 'Day Use Room'],
    ['double_occ_trans', 'Double Occ (Trans)'],
    ['double_occ_comp', 'Double Occ (Comp)'],
    ['guest_trans', 'No. Guest (Trans)'],
    ['guest_comp', 'No. Guest (Comp)'],
    ['day_use_guest', 'Day Use Guest'],
    ['house_use', 'House Use'],
    ['rooms_sold', 'Rooms Sold'],
    ['food_covers', 'Food Covers']
  ];

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'admin'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="font-display text-2xl text-ink">Night Audit Report</h1>
            <p className="text-slate text-sm">Laporan operasional & revenue harian</p>
          </div>
          <form method="get" className="flex items-center gap-2">
            <input type="date" name="date" defaultValue={date} className="border border-line rounded px-3 py-1.5 text-sm" />
            <button className="bg-ink text-white text-sm px-3 py-1.5 rounded font-semibold">Tampilkan</button>
          </form>
        </div>

        <details className="bg-white rounded-lg border border-line mb-6 open:pb-4" open={!existingStats}>
          <summary className="px-5 py-3 font-semibold text-ink cursor-pointer">
            {existingStats ? 'Ubah Statistik Harian' : 'Input Statistik Harian (belum diisi)'}
          </summary>
          <form action={action} className="grid grid-cols-3 gap-3 px-5">
            {statFields.map(([field, label]) => (
              <div key={field}>
                <label className="block text-xs text-slate mb-1">{label}</label>
                <input
                  type="number"
                  name={field}
                  defaultValue={(existingStats as any)?.[field] ?? 0}
                  className="w-full border border-line rounded px-2 py-1.5 text-sm"
                />
              </div>
            ))}
            <div className="col-span-3 flex gap-3 pt-2">
              <button className="bg-ink text-white text-sm px-4 py-2 rounded font-semibold">Simpan Statistik</button>
            </div>
          </form>
          <form action={postRoomAction} className="px-5 pt-3">
            <button className="text-xs font-semibold border border-line rounded px-3 py-1.5 text-ink">
              Posting Room Revenue Otomatis untuk Tanggal Ini
            </button>
            <span className="text-xs text-slate ml-2">(dari semua reservasi in-house, sekali per tanggal)</span>
          </form>

          <form action={closeToGLAction} className="px-5 pt-3 pb-1">
            <button className="text-xs font-semibold bg-ink text-white rounded px-3 py-1.5">
              🔒 Tutup Night Audit & Posting ke General Ledger
            </button>
            {(existingStats as any)?.gl_posted ? (
              <span className="text-xs text-good ml-2 font-semibold">
                ✅ Sudah di-posting ke GL ({new Date((existingStats as any).gl_posted_at).toLocaleString('id-ID')}) — posting ulang aman, akan menimpa jurnal lama
              </span>
            ) : (
              <span className="text-xs text-brass ml-2 font-semibold">⚠️ Belum di-posting ke GL untuk tanggal ini</span>
            )}
          </form>
        </details>

        <div className="bg-white rounded-lg border border-line p-5 mb-6 overflow-x-auto">
          <h2 className="font-semibold text-ink mb-3">🛌 Guest In-House ({guestsInHouse?.length ?? 0})</h2>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs uppercase text-slate border-b border-line">
                <th className="text-left py-2">Kamar</th>
                <th className="text-left py-2">Tamu</th>
                <th className="text-left py-2">Check-in</th>
                <th className="text-left py-2">Check-out</th>
                <th className="text-right py-2">Room Rate</th>
              </tr>
            </thead>
            <tbody>
              {guestsInHouse?.map((g: any) => (
                <tr key={g.id} className="border-b border-line">
                  <td className="py-1.5 font-medium">{g.rooms?.room_number}</td>
                  <td className="py-1.5">{g.guests?.full_name}</td>
                  <td className="py-1.5">{g.check_in_date}</td>
                  <td className="py-1.5">{g.check_out_date}</td>
                  <td className="py-1.5 text-right">Rp {Number(g.room_rate).toLocaleString('id-ID')}</td>
                </tr>
              ))}
              {(!guestsInHouse || guestsInHouse.length === 0) && (
                <tr><td colSpan={5} className="py-4 text-center text-slate text-xs">Tidak ada tamu in-house pada tanggal ini.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="bg-white rounded-lg border border-line p-5 overflow-x-auto">
          <div className="text-center mb-4">
            <div className="text-xs text-slate">Date: {date}</div>
            <div className="font-display text-lg text-ink">( On Night Audit )</div>
          </div>
          <table className="report-table">
            <thead>
              <tr>
                <th rowSpan={2} className="align-bottom">Description</th>
                <th colSpan={2}>Today</th>
                <th colSpan={2}>Month To Date</th>
                <th rowSpan={2} className="align-bottom">Variance<br/>Vs Budget</th>
                <th rowSpan={2} className="align-bottom">Same Month<br/>Last Year</th>
                <th colSpan={2}>Variance Vs Last Year</th>
              </tr>
              <tr>
                <th>Actual</th><th>Budget</th><th>Actual</th><th>Budget</th><th>Actual</th><th>%</th>
              </tr>
            </thead>
            <tbody>
              {report.stats.map((l) => <Row key={l.label} line={l} />)}

              <tr><td colSpan={9}>&nbsp;</td></tr>
              {report.food.lines.map((l) => <Row key={l.label + '-food'} line={l} />)}
              <Row line={report.food.totalLine} />

              {report.beverage.lines.map((l) => <Row key={l.label + '-bev'} line={l} />)}
              <Row line={report.beverage.totalLine} />

              {report.fbSundry.lines.map((l) => <Row key={l.label + '-fbs'} line={l} />)}
              <Row line={report.fbSundry.totalLine} />

              <Row line={report.totalFBLine} />

              {report.otherSundry.lines.map((l) => <Row key={l.label + '-os'} line={l} />)}
              <Row line={report.otherSundry.totalLine} />

              <tr className="grand-total"><td colSpan={9}></td></tr>
              <Row line={report.totalRevenueLine} />

              <tr><td colSpan={9}>&nbsp;</td></tr>
              <tr>
                <td className="font-semibold">TOTAL SERVICES</td>
                <td>{fmt(report.services.today)}</td><td></td>
                <td>{fmt(report.services.mtd)}</td><td></td><td></td><td></td><td></td><td></td>
              </tr>
              <tr>
                <td className="font-semibold">TOTAL TAX</td>
                <td>{fmt(report.tax.today)}</td><td></td>
                <td>{fmt(report.tax.mtd)}</td><td></td><td></td><td></td><td></td><td></td>
              </tr>
              <tr className="grand-total">
                <td>TOTAL INCLUDE SERVICE & TAX</td>
                <td>{fmt(report.totalRevenueLine.todayActual + report.services.today + report.tax.today)}</td>
                <td>{fmt(report.totalRevenueLine.todayBudget)}</td>
                <td>{fmt(report.totalRevenueLine.mtdActual + report.services.mtd + report.tax.mtd)}</td>
                <td>{fmt(report.totalRevenueLine.mtdBudget)}</td>
                <td>{fmt(report.totalRevenueLine.varianceVsBudget)}</td>
                <td>{fmt(report.totalRevenueLine.lastYearActual)}</td>
                <td>{fmt(report.totalRevenueLine.varianceVsLastYear)}</td>
                <td>{fmtPct(report.totalRevenueLine.varianceVsLastYearPct)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-2 gap-6 mt-6">
          <div className="bg-white rounded-lg border border-line p-5">
            <h2 className="font-semibold text-ink mb-3">💰 FO Cash Summary</h2>
            <table className="w-full text-sm">
              <tbody>
                {Object.entries(METHOD_META).map(([key, meta]) => (
                  <tr key={key} className="border-b border-line">
                    <td className="py-1.5">{meta.icon} {meta.label}</td>
                    <td className="py-1.5 text-right">{foByMethod[key] ? `Rp ${Math.round(foByMethod[key]).toLocaleString('id-ID')}` : '—'}</td>
                  </tr>
                ))}
                <tr className="font-bold border-t-2 border-ink">
                  <td className="py-2">Total Penerimaan Hari Ini</td>
                  <td className="py-2 text-right">Rp {Math.round(foTotal).toLocaleString('id-ID')}</td>
                </tr>
              </tbody>
            </table>
            <p className="text-[11px] text-slate mt-2">Detail per shift tersedia di menu FO Cash Report.</p>
          </div>

          <div className="bg-white rounded-lg border border-line p-5">
            <h2 className="font-semibold text-ink mb-3">📋 Summary Detil Transaksi ({dayTransactions?.length ?? 0})</h2>
            <div className="max-h-64 overflow-y-auto">
              <table className="w-full text-sm">
                <tbody>
                  {dayTransactions?.map((t: any) => (
                    <tr key={t.id} className="border-b border-line">
                      <td className="py-1.5">
                        <div className="font-medium">{t.reservations?.rooms?.room_number ? `${t.reservations.rooms.room_number} — ` : ''}{t.revenue_accounts?.name}</div>
                        <div className="text-[11px] text-slate">{t.reservations?.guests?.full_name}{t.description ? ` · ${t.description}` : ''}</div>
                      </td>
                      <td className="py-1.5 text-right align-top">Rp {Number(t.amount).toLocaleString('id-ID')}</td>
                    </tr>
                  ))}
                  {(!dayTransactions || dayTransactions.length === 0) && (
                    <tr><td className="py-4 text-center text-slate text-xs">Tidak ada transaksi pada tanggal ini.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
