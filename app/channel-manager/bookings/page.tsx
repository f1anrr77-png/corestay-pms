import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import ChannelManagerTabs from '../ChannelManagerTabs';
import { approveOtaBooking, rejectOtaBooking, simulateIncomingBooking } from '../actions';

export default async function BookingsPage({ searchParams }: { searchParams: { channel?: string } }) {
  const profile = await getProfile();
  const supabase = createClient();

  const { data: channels } = await supabase.from('ota_channels').select('*').order('created_at');
  const { data: roomTypes } = await supabase.from('room_types').select('id, name').order('name');

  let query = supabase
    .from('ota_bookings')
    .select('*, ota_channels(id, name), room_types(name), reservations(id), rooms(room_number)')
    .order('received_at', { ascending: false })
    .limit(100);

  // Filter opsional per channel (query string ?channel=<id>) — read-only, aman dari input bebas
  // karena hanya dipakai untuk .eq() pada kolom uuid, bukan dieksekusi sebagai query mentah.
  const channelFilter = searchParams?.channel;
  if (channelFilter) query = query.eq('channel_id', channelFilter);

  const { data: bookings } = await query;

  const pending = (bookings ?? []).filter((b: any) => b.status === 'pending');
  const processed = (bookings ?? []).filter((b: any) => b.status !== 'pending');

  const statusBadge: Record<string, string> = {
    pending: 'bg-amber-100 text-amber-800',
    approved: 'bg-green-100 text-good',
    rejected: 'bg-red-100 text-bad'
  };

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-4xl">
        <h1 className="font-display text-2xl text-ink mb-1">🌐 Channel Manager OTA</h1>
        <p className="text-slate text-sm mb-6">Booking yang masuk dari semua channel OTA — approve untuk mengunci kamar, atau reject bila tidak bisa dipenuhi.</p>

        <ChannelManagerTabs />

        {/* CHANNEL FILTER */}
        <form method="get" className="flex items-center gap-2 mb-4">
          <label className="text-xs text-slate font-semibold">Filter channel:</label>
          <select name="channel" defaultValue={channelFilter ?? ''} className="border border-line rounded px-2 py-1.5 text-sm">
            <option value="">Semua channel</option>
            {channels?.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <button className="text-xs font-semibold bg-white border border-line px-3 py-1.5 rounded">Terapkan</button>
        </form>

        {/* PENDING APPROVAL */}
        <div className="bg-white rounded-lg border-2 border-brass overflow-hidden mb-6">
          <div className="px-4 py-3 font-semibold text-sm text-ink bg-amber-50">
            ⏳ Menunggu Approval ({pending.length})
          </div>
          <div className="divide-y divide-line">
            {pending.map((b: any) => (
              <div key={b.id} className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="text-sm">
                  <div className="font-medium text-ink">{b.guest_name} — {b.room_types?.name ?? '⚠️ Tipe kamar tidak dikenali'}</div>
                  <div className="text-xs text-slate">
                    {b.ota_channels?.name} · {b.check_in_date} – {b.check_out_date} · Rp {Number(b.rate).toLocaleString('id-ID')}
                  </div>
                </div>
                <div className="flex gap-2 shrink-0">
                  <form action={approveOtaBooking.bind(null, b.id)}>
                    <button className="text-xs font-semibold bg-good text-white px-3 py-1.5 rounded">✓ Approve</button>
                  </form>
                  <form action={rejectOtaBooking.bind(null, b.id)}>
                    <button className="text-xs font-semibold bg-bad text-white px-3 py-1.5 rounded">✕ Reject</button>
                  </form>
                </div>
              </div>
            ))}
            {pending.length === 0 && (
              <div className="px-4 py-6 text-center text-slate text-xs">Tidak ada booking OTA menunggu approval.</div>
            )}
          </div>
        </div>

        {/* SIMULATE (TESTING) */}
        <details className="bg-white rounded-lg border border-line p-5 mb-6">
          <summary className="font-semibold text-ink text-sm cursor-pointer">
            🧪 Simulasikan Booking Masuk (khusus testing, sebelum channel asli terhubung)
          </summary>
          {(!channels || channels.length === 0 || !roomTypes || roomTypes.length === 0) ? (
            <p className="text-xs text-slate mt-3">
              Tambahkan minimal 1 channel (tab Channels) dan 1 tipe kamar (Setup Awal → Master Kamar) dulu sebelum bisa simulasi.
            </p>
          ) : (
            <form action={simulateIncomingBooking} className="grid grid-cols-2 gap-3 mt-4">
              <select name="channel_id" required className="col-span-2 border border-line rounded px-2 py-1.5 text-sm">
                <option value="">Pilih channel…</option>
                {channels?.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <input name="guest_name" placeholder="Nama tamu" required maxLength={120} className="border border-line rounded px-2 py-1.5 text-sm" />
              <input name="guest_phone" placeholder="No. telepon" maxLength={30} className="border border-line rounded px-2 py-1.5 text-sm" />
              <select name="room_type_id" required className="border border-line rounded px-2 py-1.5 text-sm">
                <option value="">Pilih tipe kamar…</option>
                {roomTypes?.map((rt: any) => <option key={rt.id} value={rt.id}>{rt.name}</option>)}
              </select>
              <input type="number" name="rate" min={0} placeholder="Rate (Rp)" required className="border border-line rounded px-2 py-1.5 text-sm" />
              <input type="date" name="check_in_date" required className="border border-line rounded px-2 py-1.5 text-sm" />
              <input type="date" name="check_out_date" required className="border border-line rounded px-2 py-1.5 text-sm" />
              <button className="col-span-2 bg-ink text-white text-sm px-4 py-2 rounded font-semibold w-fit">Kirim Simulasi Booking</button>
            </form>
          )}
        </details>

        {/* HISTORY */}
        <div className="bg-white rounded-lg border border-line overflow-hidden">
          <div className="px-4 py-3 font-semibold text-sm text-ink bg-mist">Riwayat Diproses</div>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs uppercase text-slate">
                <th className="text-left px-4 py-2">Tamu</th>
                <th className="text-left px-4 py-2">Channel</th>
                <th className="text-left px-4 py-2">Kamar</th>
                <th className="text-left px-4 py-2">Tanggal</th>
                <th className="text-left px-4 py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {processed.map((b: any) => (
                <tr key={b.id} className="border-t border-line">
                  <td className="px-4 py-2">{b.guest_name}</td>
                  <td className="px-4 py-2">{b.ota_channels?.name}</td>
                  <td className="px-4 py-2">{b.rooms?.room_number ?? '—'}</td>
                  <td className="px-4 py-2">{b.check_in_date} – {b.check_out_date}</td>
                  <td className="px-4 py-2">
                    <span className={`text-xs font-semibold px-2 py-1 rounded ${statusBadge[b.status]}`}>
                      {b.status === 'approved' ? 'Approved' : 'Rejected'}
                    </span>
                  </td>
                </tr>
              ))}
              {processed.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-6 text-center text-slate text-xs">Belum ada riwayat.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
