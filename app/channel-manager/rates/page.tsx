import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import ChannelManagerTabs from '../ChannelManagerTabs';
import { saveChannelRates } from '../actions';

export default async function RatesPage() {
  const profile = await getProfile();
  const supabase = createClient();

  const { data: channels } = await supabase.from('ota_channels').select('*').order('created_at');
  const { data: roomTypes } = await supabase.from('room_types').select('id, name, base_rate').order('name');
  const { data: rooms } = await supabase.from('rooms').select('id, room_type_id');
  const { data: existingRates } = await supabase.from('ota_channel_rates').select('*');

  // Total kamar per tipe — dipakai sebagai default allotment & batas atas informasi (bukan hard limit,
  // karena hotel boleh sengaja menjual allotment lebih kecil dari total kamar per channel).
  const roomCountByType = new Map<string, number>();
  for (const r of rooms ?? []) {
    const key = r.room_type_id as string;
    roomCountByType.set(key, (roomCountByType.get(key) ?? 0) + 1);
  }

  const rateMap = new Map<string, any>();
  for (const rr of existingRates ?? []) {
    rateMap.set(`${rr.channel_id}:${rr.room_type_id}`, rr);
  }

  const roomTypeIdsCsv = (roomTypes ?? []).map((rt: any) => rt.id).join(',');

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-5xl">
        <h1 className="font-display text-2xl text-ink mb-1">🌐 Channel Manager OTA</h1>
        <p className="text-slate text-sm mb-6">
          Rate & Availability (ARI) — atur harga jual dan jatah kamar (allotment) per channel, per tipe kamar. Channel yang di-tutup jual tidak akan menerima booking baru untuk tipe kamar itu.
        </p>

        <ChannelManagerTabs />

        {(!channels || channels.length === 0) && (
          <div className="bg-white rounded-lg border border-line p-6 text-center text-slate text-sm">
            Belum ada channel terhubung. Tambahkan channel dulu di tab <strong>Channels</strong>.
          </div>
        )}
        {(!roomTypes || roomTypes.length === 0) && (
          <div className="bg-white rounded-lg border border-line p-6 text-center text-slate text-sm">
            Belum ada tipe kamar terdaftar. Tambahkan tipe kamar dulu di menu Setup Awal → Master Kamar.
          </div>
        )}

        <div className="space-y-6">
          {(channels ?? []).map((c: any) => (
            <form
              key={c.id}
              action={saveChannelRates.bind(null, c.id)}
              className="bg-white rounded-lg border border-line overflow-hidden"
            >
              <input type="hidden" name="room_type_ids" value={roomTypeIdsCsv} />
              <div className="px-4 py-3 font-semibold text-sm text-ink bg-mist flex items-center justify-between">
                <span>{c.name}</span>
                <span className={`text-[11px] font-semibold px-2 py-0.5 rounded ${c.is_active ? 'bg-green-100 text-good' : 'bg-gray-100 text-slate'}`}>
                  {c.is_active ? 'Sync Active' : 'Nonaktif'}
                </span>
              </div>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs uppercase text-slate">
                    <th className="text-left px-4 py-2">Tipe Kamar</th>
                    <th className="text-left px-4 py-2">Rate Dasar</th>
                    <th className="text-left px-4 py-2">Rate di Channel Ini (Rp)</th>
                    <th className="text-left px-4 py-2">Allotment (jatah kamar)</th>
                    <th className="text-left px-4 py-2">Jual?</th>
                  </tr>
                </thead>
                <tbody>
                  {(roomTypes ?? []).map((rt: any) => {
                    const existing = rateMap.get(`${c.id}:${rt.id}`);
                    const totalRooms = roomCountByType.get(rt.id) ?? 0;
                    const defaultRate = existing ? Number(existing.rate) : Number(rt.base_rate ?? 0);
                    const defaultAllotment = existing ? existing.allotment : totalRooms;
                    const defaultOpen = existing ? existing.is_open : true;
                    return (
                      <tr key={rt.id} className="border-t border-line">
                        <td className="px-4 py-2 font-medium">
                          {rt.name}
                          <input type="hidden" name={`name_${rt.id}`} value={rt.name} />
                        </td>
                        <td className="px-4 py-2 text-slate">Rp {Number(rt.base_rate ?? 0).toLocaleString('id-ID')}</td>
                        <td className="px-4 py-2">
                          <input
                            type="number"
                            min={0}
                            step="1"
                            name={`rate_${rt.id}`}
                            defaultValue={defaultRate}
                            required
                            className="border border-line rounded px-2 py-1 text-sm w-32"
                          />
                        </td>
                        <td className="px-4 py-2">
                          <input
                            type="number"
                            min={0}
                            step="1"
                            name={`allotment_${rt.id}`}
                            defaultValue={defaultAllotment}
                            required
                            className="border border-line rounded px-2 py-1 text-sm w-24"
                          />
                          <span className="text-[11px] text-slate ml-1.5">/ {totalRooms} kamar</span>
                        </td>
                        <td className="px-4 py-2">
                          <input type="checkbox" name={`open_${rt.id}`} defaultChecked={defaultOpen} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="px-4 py-3 bg-mist">
                <button className="bg-ink text-white text-sm px-4 py-1.5 rounded font-semibold">
                  Simpan Rate & Availability — {c.name}
                </button>
              </div>
            </form>
          ))}
        </div>
      </main>
    </div>
  );
}
