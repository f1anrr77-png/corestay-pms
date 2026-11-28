import Link from 'next/link';
import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import ChannelManagerTabs from './ChannelManagerTabs';

export default async function ChannelManagerDashboardPage() {
  const profile = await getProfile();
  const supabase = createClient();

  const { data: channels } = await supabase.from('ota_channels').select('*').order('created_at');
  const { data: bookings } = await supabase
    .from('ota_bookings')
    .select('*, ota_channels(name), room_types(name)')
    .order('received_at', { ascending: false })
    .limit(200);

  const now = new Date();
  const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  const todayStr = now.toISOString().slice(0, 10);

  const allBookings = bookings ?? [];
  const pending = allBookings.filter((b: any) => b.status === 'pending');
  const bookingsThisMonth = allBookings.filter((b: any) => (b.received_at ?? '').slice(0, 10) >= monthStart);
  const approvedThisMonth = bookingsThisMonth.filter((b: any) => b.status === 'approved');
  const revenueThisMonth = approvedThisMonth.reduce((sum: number, b: any) => sum + Number(b.rate || 0), 0);

  const upcomingArrivals = allBookings
    .filter((b: any) => b.status === 'approved' && b.check_in_date >= todayStr)
    .sort((a: any, b: any) => (a.check_in_date > b.check_in_date ? 1 : -1))
    .slice(0, 5);

  const activeChannels = (channels ?? []).filter((c: any) => c.is_active);

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-5xl">
        <h1 className="font-display text-2xl text-ink mb-1">🌐 Channel Manager OTA</h1>
        <p className="text-slate text-sm mb-6">
          Booking dari OTA masuk lewat webhook → begitu di-approve, kamar & tanggal langsung terkunci real-time, mencegah double-booking lintas channel.
        </p>

        <ChannelManagerTabs />

        {/* CONNECTED CHANNEL BADGES */}
        <div className="flex flex-wrap gap-3 mb-6">
          {(channels ?? []).map((c: any) => (
            <div key={c.id} className="bg-white border border-line rounded-lg px-4 py-2.5 min-w-[140px]">
              <div className="text-sm font-semibold text-ink">{c.name}</div>
              <div className={`text-[11px] font-semibold mt-0.5 ${c.is_active ? 'text-good' : 'text-slate'}`}>
                {c.is_active ? '● Sync Active' : '○ Nonaktif'}
              </div>
            </div>
          ))}
          {(!channels || channels.length === 0) && (
            <Link href="/channel-manager/channels" className="text-sm text-slate underline">
              Belum ada channel — tambahkan channel pertama di sini →
            </Link>
          )}
        </div>

        {/* STAT CARDS */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
          <div className="bg-white rounded-lg border border-line p-4">
            <div className="text-xs text-slate uppercase font-semibold">Channel Terhubung</div>
            <div className="text-2xl font-display text-ink mt-1">{channels?.length ?? 0}</div>
            <div className="text-[11px] text-slate mt-0.5">{activeChannels.length} aktif</div>
          </div>
          <div className="bg-white rounded-lg border-2 border-brass p-4">
            <div className="text-xs text-slate uppercase font-semibold">Menunggu Approval</div>
            <div className="text-2xl font-display text-ink mt-1">{pending.length}</div>
            <Link href="/channel-manager/bookings" className="text-[11px] text-brass font-semibold underline">Proses sekarang →</Link>
          </div>
          <div className="bg-white rounded-lg border border-line p-4">
            <div className="text-xs text-slate uppercase font-semibold">Booking Bulan Ini</div>
            <div className="text-2xl font-display text-ink mt-1">{bookingsThisMonth.length}</div>
            <div className="text-[11px] text-slate mt-0.5">{approvedThisMonth.length} approved</div>
          </div>
          <div className="bg-white rounded-lg border border-line p-4">
            <div className="text-xs text-slate uppercase font-semibold">Estimasi Revenue OTA</div>
            <div className="text-lg font-display text-ink mt-1">Rp {revenueThisMonth.toLocaleString('id-ID')}</div>
            <div className="text-[11px] text-slate mt-0.5">Bulan berjalan, booking approved</div>
          </div>
        </div>

        <div className="grid md:grid-cols-2 gap-6">
          {/* PENDING QUICK LIST */}
          <div className="bg-white rounded-lg border border-line overflow-hidden">
            <div className="px-4 py-3 font-semibold text-sm text-ink bg-amber-50 flex items-center justify-between">
              <span>⏳ Menunggu Approval</span>
              <Link href="/channel-manager/bookings" className="text-xs text-brass underline">Lihat semua</Link>
            </div>
            <div className="divide-y divide-line">
              {pending.slice(0, 5).map((b: any) => (
                <div key={b.id} className="px-4 py-2.5 text-sm">
                  <div className="font-medium text-ink">{b.guest_name} — {b.room_types?.name ?? '⚠️ Tipe kamar tidak dikenali'}</div>
                  <div className="text-xs text-slate">{b.ota_channels?.name} · {b.check_in_date} – {b.check_out_date}</div>
                </div>
              ))}
              {pending.length === 0 && <div className="px-4 py-6 text-center text-slate text-xs">Tidak ada booking menunggu approval.</div>}
            </div>
          </div>

          {/* UPCOMING ARRIVALS */}
          <div className="bg-white rounded-lg border border-line overflow-hidden">
            <div className="px-4 py-3 font-semibold text-sm text-ink bg-mist flex items-center justify-between">
              <span>🛬 Kedatangan Mendatang (dari OTA)</span>
              <Link href="/channel-manager/calendar" className="text-xs text-slate underline">Lihat kalender</Link>
            </div>
            <div className="divide-y divide-line">
              {upcomingArrivals.map((b: any) => (
                <div key={b.id} className="px-4 py-2.5 text-sm">
                  <div className="font-medium text-ink">{b.check_in_date} — {b.guest_name}</div>
                  <div className="text-xs text-slate">{b.ota_channels?.name} · {b.room_types?.name ?? '—'}</div>
                </div>
              ))}
              {upcomingArrivals.length === 0 && <div className="px-4 py-6 text-center text-slate text-xs">Belum ada kedatangan terjadwal dari OTA.</div>}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
