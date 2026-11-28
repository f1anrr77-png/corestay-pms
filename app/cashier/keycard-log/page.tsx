import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import { addKeycardLog } from './actions';

const ACTION_LABEL: Record<string, { label: string; style: string }> = {
  issued: { label: 'Diterbitkan', style: 'bg-green-100 text-good' },
  reissued: { label: 'Diterbitkan Ulang', style: 'bg-blue-100 text-blue-800' },
  deactivated: { label: 'Dinonaktifkan', style: 'bg-gray-100 text-slate' },
  returned: { label: 'Dikembalikan', style: 'bg-green-100 text-good' },
  lost: { label: 'Hilang', style: 'bg-red-100 text-bad' }
};

export default async function KeycardLogPage({ searchParams }: { searchParams: { start?: string; end?: string } }) {
  const profile = await getProfile();
  const supabase = createClient();

  const today = new Date().toISOString().slice(0, 10);
  const start = searchParams?.start || today;
  const end = searchParams?.end || today;

  const { data: rooms } = await supabase.from('rooms').select('id, room_number').order('room_number');
  const { data: logs } = await supabase
    .from('keycard_log')
    .select('*, rooms(room_number), profiles(full_name)')
    .gte('logged_at', `${start}T00:00:00`)
    .lte('logged_at', `${end}T23:59:59`)
    .order('logged_at', { ascending: false });

  const counts: Record<string, number> = {};
  for (const l of logs ?? []) counts[l.action] = (counts[l.action] ?? 0) + 1;

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-4xl">
        <h1 className="font-display text-2xl text-ink mb-1">🔑 KeyCard Log Report</h1>
        <p className="text-slate text-sm mb-6">Catatan penerbitan, penerbitan ulang, penonaktifan, pengembalian dan kehilangan kartu kunci kamar.</p>

        <div className="bg-white rounded-lg border border-line p-5 mb-6">
          <h2 className="font-semibold text-ink text-sm mb-3">+ Catat Aktivitas Keycard</h2>
          {(!rooms || rooms.length === 0) ? (
            <p className="text-xs text-slate">Belum ada kamar terdaftar.</p>
          ) : (
            <form action={addKeycardLog} className="grid grid-cols-2 md:grid-cols-4 gap-3 items-end">
              <select name="room_id" required className="border border-line rounded px-2 py-1.5 text-sm">
                <option value="">Pilih kamar…</option>
                {rooms.map((r: any) => <option key={r.id} value={r.id}>Kamar {r.room_number}</option>)}
              </select>
              <select name="action" required defaultValue="issued" className="border border-line rounded px-2 py-1.5 text-sm">
                {Object.entries(ACTION_LABEL).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
              <input name="card_number" placeholder="No. kartu (opsional)" maxLength={40} className="border border-line rounded px-2 py-1.5 text-sm" />
              <input name="notes" placeholder="Catatan (opsional)" maxLength={200} className="border border-line rounded px-2 py-1.5 text-sm" />
              <button className="bg-ink text-white text-sm px-4 py-1.5 rounded font-semibold w-fit">Simpan</button>
            </form>
          )}
          <p className="text-[11px] text-slate mt-2">Jika kamar sedang in-house, nama tamu & reservasi terisi otomatis.</p>
        </div>

        <form method="get" className="flex gap-3 items-end mb-4 bg-white border border-line rounded-lg p-4">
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

        <div className="flex flex-wrap gap-2 mb-4 text-xs">
          {Object.entries(ACTION_LABEL).map(([k, v]) => (
            <span key={k} className={`px-2 py-1 rounded font-semibold ${v.style}`}>{v.label}: {counts[k] ?? 0}</span>
          ))}
        </div>

        <div className="bg-white rounded-lg border border-line overflow-hidden">
          <div className="px-4 py-3 font-semibold text-sm text-ink bg-mist">Log Keycard ({logs?.length ?? 0})</div>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs uppercase text-slate">
                <th className="text-left px-4 py-2">Waktu</th>
                <th className="text-left px-4 py-2">Kamar</th>
                <th className="text-left px-4 py-2">Tamu</th>
                <th className="text-left px-4 py-2">Aksi</th>
                <th className="text-left px-4 py-2">No. Kartu</th>
                <th className="text-left px-4 py-2">Petugas</th>
                <th className="text-left px-4 py-2">Catatan</th>
              </tr>
            </thead>
            <tbody>
              {logs?.map((l: any) => (
                <tr key={l.id} className="border-t border-line">
                  <td className="px-4 py-2 text-xs">{new Date(l.logged_at).toLocaleString('id-ID')}</td>
                  <td className="px-4 py-2 font-medium">{l.rooms?.room_number}</td>
                  <td className="px-4 py-2">{l.guest_name ?? '—'}</td>
                  <td className="px-4 py-2">
                    <span className={`text-xs font-semibold px-2 py-1 rounded ${ACTION_LABEL[l.action]?.style}`}>{ACTION_LABEL[l.action]?.label ?? l.action}</span>
                  </td>
                  <td className="px-4 py-2 text-slate">{l.card_number ?? '—'}</td>
                  <td className="px-4 py-2 text-slate">{l.profiles?.full_name ?? '—'}</td>
                  <td className="px-4 py-2 text-xs text-slate">{l.notes ?? ''}</td>
                </tr>
              ))}
              {(!logs || logs.length === 0) && (
                <tr><td colSpan={7} className="px-4 py-6 text-center text-slate text-xs">Belum ada log keycard pada periode ini.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
