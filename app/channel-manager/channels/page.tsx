import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import ChannelManagerTabs from '../ChannelManagerTabs';
import { createChannel, toggleAutoApprove, toggleChannelActive } from '../actions';

export default async function ChannelsPage() {
  const profile = await getProfile();
  const supabase = createClient();

  const { data: channels } = await supabase.from('ota_channels').select('*').order('created_at');

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-5xl">
        <h1 className="font-display text-2xl text-ink mb-1">🌐 Channel Manager OTA</h1>
        <p className="text-slate text-sm mb-6">Kelola koneksi ke tiap channel OTA — webhook, secret, auto-approve, dan aktif/nonaktif.</p>

        <ChannelManagerTabs />

        <div className="bg-white rounded-lg border border-line overflow-hidden mb-6">
          <div className="px-4 py-3 font-semibold text-sm text-ink bg-mist">Channel Terhubung</div>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs uppercase text-slate">
                <th className="text-left px-4 py-2">Nama</th>
                <th className="text-left px-4 py-2">Webhook URL</th>
                <th className="text-left px-4 py-2">Secret</th>
                <th className="text-left px-4 py-2">Status</th>
                <th className="text-left px-4 py-2">Auto-Approve</th>
              </tr>
            </thead>
            <tbody>
              {channels?.map((c: any) => (
                <tr key={c.id} className="border-t border-line align-top">
                  <td className="px-4 py-2 font-medium">{c.name}</td>
                  <td className="px-4 py-2">
                    <code className="text-[11px] bg-mist px-2 py-1 rounded break-all">
                      /api/webhooks/ota/{c.code}
                    </code>
                  </td>
                  <td className="px-4 py-2">
                    <code className="text-[11px] bg-mist px-2 py-1 rounded">{c.webhook_secret}</code>
                  </td>
                  <td className="px-4 py-2">
                    <form action={toggleChannelActive.bind(null, c.id, c.is_active)}>
                      <button className={`text-xs font-semibold px-2 py-1 rounded ${c.is_active ? 'bg-green-100 text-good' : 'bg-gray-100 text-slate'}`}>
                        {c.is_active ? '● Sync Active' : '○ Nonaktif'}
                      </button>
                    </form>
                  </td>
                  <td className="px-4 py-2">
                    <form action={toggleAutoApprove.bind(null, c.id, c.auto_approve)}>
                      <button className={`text-xs font-semibold px-2 py-1 rounded ${c.auto_approve ? 'bg-green-100 text-good' : 'bg-gray-100 text-slate'}`}>
                        {c.auto_approve ? '⚡ ON (real-time)' : '⏸ OFF (perlu approve manual)'}
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
              {(!channels || channels.length === 0) && (
                <tr><td colSpan={5} className="px-4 py-6 text-center text-slate text-xs">Belum ada channel terhubung.</td></tr>
              )}
            </tbody>
          </table>
          <form action={createChannel} className="flex gap-2 px-4 py-3 bg-mist flex-wrap items-center">
            <input name="name" placeholder="Nama channel (Booking.com)" required maxLength={80} className="border border-line rounded px-2 py-1.5 text-sm" />
            <input name="code" placeholder="kode-url (booking-com)" required maxLength={40} className="border border-line rounded px-2 py-1.5 text-sm" />
            <label className="flex items-center gap-1.5 text-xs">
              <input type="checkbox" name="auto_approve" /> Auto-approve
            </label>
            <button className="bg-ink text-white text-sm px-3 py-1.5 rounded font-semibold">+ Tambah Channel</button>
          </form>
        </div>

        <p className="text-xs text-slate">
          💡 Setelah channel dibuat, daftarkan URL webhook di atas pada dashboard OTA terkait (Booking.com Connectivity, Agoda YCS, dsb) supaya booking masuk otomatis.
          Lanjut atur rate & jatah kamar per channel di tab <strong>Rates & Availability</strong>.
        </p>
      </main>
    </div>
  );
}
