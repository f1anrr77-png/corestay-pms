import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';

export default async function GuestHistoryCardPage({ searchParams }: { searchParams: { q?: string } }) {
  const profile = await getProfile();
  const supabase = createClient();
  const q = (searchParams?.q || '').trim();

  let guests: any[] = [];
  if (q.length >= 2) {
    const { data } = await supabase
      .from('guests')
      .select('*')
      .or(`full_name.ilike.%${q}%,phone.ilike.%${q}%,id_number.ilike.%${q}%`)
      .limit(20);
    guests = data ?? [];
  }

  let history: any[] = [];
  let selectedGuest: any = null;
  if (guests.length === 1) {
    selectedGuest = guests[0];
    const { data } = await supabase
      .from('reservations')
      .select('*, rooms(room_number, room_types(name))')
      .eq('guest_id', selectedGuest.id)
      .order('check_in_date', { ascending: false });
    history = data ?? [];
  }

  const statusLabel: Record<string, string> = {
    booked: 'Booked', checked_in: 'Check-in', checked_out: 'Check-out', cancelled: 'Batal', no_show: 'No Show'
  };

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-3xl">
        <h1 className="font-display text-2xl text-ink mb-1">🪪 Guest History Card</h1>
        <p className="text-slate text-sm mb-6">Cari tamu untuk melihat seluruh riwayat menginapnya</p>

        <form method="get" className="flex gap-2 mb-6">
          <input
            name="q"
            defaultValue={q}
            placeholder="Cari nama, no. telepon, atau no. identitas…"
            className="flex-1 border border-line rounded px-3 py-2 text-sm"
          />
          <button className="bg-ink text-white text-sm px-4 py-2 rounded font-semibold">Cari</button>
        </form>

        {q.length >= 2 && guests.length === 0 && (
          <div className="bg-white rounded-lg border border-line p-8 text-center text-slate text-sm">Tamu tidak ditemukan.</div>
        )}

        {guests.length > 1 && (
          <div className="bg-white rounded-lg border border-line divide-y divide-line">
            {guests.map((g) => (
              <a key={g.id} href={`/guests/history?q=${encodeURIComponent(g.phone || g.full_name)}`} className="block px-4 py-3 hover:bg-mist">
                <div className="font-medium text-ink">{g.full_name}</div>
                <div className="text-xs text-slate">{g.phone} · {g.id_type} {g.id_number}</div>
              </a>
            ))}
          </div>
        )}

        {selectedGuest && (
          <>
            <div className="bg-white rounded-lg border border-line p-5 mb-6">
              <h2 className="font-semibold text-ink mb-2">{selectedGuest.full_name}</h2>
              <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm text-slate">
                <div>📞 {selectedGuest.phone || '—'}</div>
                <div>✉️ {selectedGuest.email || '—'}</div>
                <div>🪪 {selectedGuest.id_type || '—'} {selectedGuest.id_number || ''}</div>
                <div>🌍 {selectedGuest.nationality || '—'}</div>
                <div>🏠 {selectedGuest.address || '—'}</div>
                <div>💼 {selectedGuest.profession || '—'}</div>
              </div>
              <div className="mt-3 pt-3 border-t border-line grid grid-cols-3 gap-3 text-center">
                <div>
                  <div className="text-xs text-slate">Total Kunjungan</div>
                  <div className="font-display text-lg text-brass">{history.filter((h) => h.status === 'checked_out').length}</div>
                </div>
                <div>
                  <div className="text-xs text-slate">Total Malam</div>
                  <div className="font-display text-lg text-ink">
                    {history
                      .filter((h) => h.status === 'checked_out')
                      .reduce((s, h) => s + Math.max(0, (new Date(h.check_out_date).getTime() - new Date(h.check_in_date).getTime()) / 86400000), 0)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate">Total Reservasi</div>
                  <div className="font-display text-lg text-ink">{history.length}</div>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-lg border border-line overflow-hidden">
              <div className="px-4 py-3 font-semibold text-sm text-ink bg-mist">Riwayat Menginap</div>
              <table className="w-full text-sm">
                <thead className="text-slate text-xs uppercase border-b border-line">
                  <tr>
                    <th className="text-left px-4 py-2">Check-in</th>
                    <th className="text-left px-4 py-2">Check-out</th>
                    <th className="text-left px-4 py-2">Kamar</th>
                    <th className="text-left px-4 py-2">Status</th>
                    <th className="text-right px-4 py-2">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {history.map((h) => (
                    <tr key={h.id}>
                      <td className="px-4 py-2">{h.check_in_date}</td>
                      <td className="px-4 py-2">{h.check_out_date}</td>
                      <td className="px-4 py-2">{h.rooms?.room_number} ({h.rooms?.room_types?.name})</td>
                      <td className="px-4 py-2">{statusLabel[h.status] ?? h.status}</td>
                      <td className="px-4 py-2 text-right">Rp {Math.round(Number(h.room_rate)).toLocaleString('id-ID')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
