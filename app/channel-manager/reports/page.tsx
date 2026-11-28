import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import ChannelManagerTabs from '../ChannelManagerTabs';

function toDateStr(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export default async function ChannelManagerReportsPage({
  searchParams
}: {
  searchParams: { start?: string; end?: string };
}) {
  const profile = await getProfile();
  const supabase = createClient();

  const now = new Date();
  const defaultStart = toDateStr(new Date(now.getFullYear(), now.getMonth(), 1));
  const defaultEnd = toDateStr(now);

  // Validasi input tanggal dari query string — kalau formatnya rusak atau end < start,
  // jatuhkan ke default supaya laporan tidak error/blank karena input URL yang salah.
  const isValidDate = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
  let start = isValidDate(searchParams?.start) ? searchParams!.start! : defaultStart;
  let end = isValidDate(searchParams?.end) ? searchParams!.end! : defaultEnd;
  if (end < start) [start, end] = [end, start];

  const { data: bookings } = await supabase
    .from('ota_bookings')
    .select('*, ota_channels(id, name)')
    .gte('received_at', `${start}T00:00:00`)
    .lte('received_at', `${end}T23:59:59`);

  type Row = { channelId: string; channelName: string; total: number; approved: number; rejected: number; pending: number; revenue: number };
  const byChannel = new Map<string, Row>();

  for (const b of bookings ?? []) {
    const channelId = b.channel_id as string;
    const channelName = b.ota_channels?.name ?? 'Tidak diketahui';
    if (!byChannel.has(channelId)) {
      byChannel.set(channelId, { channelId, channelName, total: 0, approved: 0, rejected: 0, pending: 0, revenue: 0 });
    }
    const row = byChannel.get(channelId)!;
    row.total += 1;
    if (b.status === 'approved') {
      row.approved += 1;
      row.revenue += Number(b.rate || 0);
    } else if (b.status === 'rejected') row.rejected += 1;
    else row.pending += 1;
  }

  const rows = Array.from(byChannel.values()).sort((a, b) => b.total - a.total);
  const grandTotal = rows.reduce((s, r) => s + r.total, 0);
  const grandRevenue = rows.reduce((s, r) => s + r.revenue, 0);

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-4xl">
        <h1 className="font-display text-2xl text-ink mb-1">🌐 Channel Manager OTA</h1>
        <p className="text-slate text-sm mb-6">Performa booking per channel — jumlah booking masuk, tingkat approval, dan estimasi revenue.</p>

        <ChannelManagerTabs />

        <form method="get" className="flex flex-wrap items-end gap-3 mb-6 bg-white border border-line rounded-lg p-4">
          <div>
            <label className="block text-xs text-slate font-semibold mb-1">Dari Tanggal</label>
            <input type="date" name="start" defaultValue={start} className="border border-line rounded px-2 py-1.5 text-sm" />
          </div>
          <div>
            <label className="block text-xs text-slate font-semibold mb-1">Sampai Tanggal</label>
            <input type="date" name="end" defaultValue={end} className="border border-line rounded px-2 py-1.5 text-sm" />
          </div>
          <button className="bg-ink text-white text-sm px-4 py-1.5 rounded font-semibold">Tampilkan</button>
        </form>

        <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-6">
          <div className="bg-white rounded-lg border border-line p-4">
            <div className="text-xs text-slate uppercase font-semibold">Total Booking Masuk</div>
            <div className="text-2xl font-display text-ink mt-1">{grandTotal}</div>
          </div>
          <div className="bg-white rounded-lg border border-line p-4">
            <div className="text-xs text-slate uppercase font-semibold">Estimasi Revenue</div>
            <div className="text-lg font-display text-ink mt-1">Rp {grandRevenue.toLocaleString('id-ID')}</div>
          </div>
          <div className="bg-white rounded-lg border border-line p-4">
            <div className="text-xs text-slate uppercase font-semibold">Periode</div>
            <div className="text-sm text-ink mt-1.5">{start} s/d {end}</div>
          </div>
        </div>

        <div className="bg-white rounded-lg border border-line overflow-hidden">
          <div className="px-4 py-3 font-semibold text-sm text-ink bg-mist">Performa per Channel</div>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs uppercase text-slate">
                <th className="text-left px-4 py-2">Channel</th>
                <th className="text-right px-4 py-2">Total Booking</th>
                <th className="text-right px-4 py-2">Approved</th>
                <th className="text-right px-4 py-2">Rejected</th>
                <th className="text-right px-4 py-2">Pending</th>
                <th className="text-right px-4 py-2">Revenue</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.channelId} className="border-t border-line">
                  <td className="px-4 py-2 font-medium">{r.channelName}</td>
                  <td className="px-4 py-2 text-right">{r.total}</td>
                  <td className="px-4 py-2 text-right text-good">{r.approved}</td>
                  <td className="px-4 py-2 text-right text-bad">{r.rejected}</td>
                  <td className="px-4 py-2 text-right text-amber-700">{r.pending}</td>
                  <td className="px-4 py-2 text-right">Rp {r.revenue.toLocaleString('id-ID')}</td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-6 text-center text-slate text-xs">Tidak ada booking OTA pada periode ini.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
