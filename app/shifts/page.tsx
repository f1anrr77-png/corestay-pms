import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import { openShift, closeShift, recordPayment } from './actions';

export default async function ShiftsPage() {
  const profile = await getProfile();
  const supabase = createClient();

  const { data: openShifts } = await supabase
    .from('shifts')
    .select('*, profiles(full_name)')
    .eq('status', 'open')
    .order('opened_at', { ascending: false });

  const { data: recentClosed } = await supabase
    .from('shifts')
    .select('*, profiles(full_name)')
    .eq('status', 'closed')
    .order('closed_at', { ascending: false })
    .limit(10);

  const { data: inHouse } = await supabase
    .from('reservations')
    .select('id, guests(full_name), rooms(room_number)')
    .eq('status', 'checked_in');

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-3xl">
        <h1 className="font-display text-2xl text-ink mb-1">🕒 Shift Kasir</h1>
        <p className="text-slate text-sm mb-6">Buka & tutup shift, catat pembayaran tamu</p>

        {(!openShifts || openShifts.length === 0) && (
          <div className="bg-white rounded-lg border border-line p-6 mb-6">
            <h2 className="font-semibold text-ink mb-3">Buka Shift Baru</h2>
            <form action={openShift} className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate mb-1">Nama Shift</label>
                <select name="shift_name" required className="w-full border border-line rounded px-3 py-2">
                  <option>Morning</option>
                  <option>Afternoon</option>
                  <option>Night</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate mb-1">Modal Awal Kas (Rp)</label>
                <input type="number" name="opening_cash" required className="w-full border border-line rounded px-3 py-2" />
              </div>
              <div className="col-span-2">
                <button className="bg-ink text-white px-5 py-2 rounded font-semibold">Buka Shift</button>
              </div>
            </form>
          </div>
        )}

        {openShifts?.map((s: any) => (
          <div key={s.id} className="bg-white rounded-lg border-2 border-good p-6 mb-6">
            <div className="flex justify-between items-start mb-4">
              <div>
                <div className="font-semibold text-ink">{s.shift_name} — Sedang Berjalan</div>
                <div className="text-xs text-slate">Kasir: {s.profiles?.full_name} · Modal: Rp {Number(s.opening_cash).toLocaleString('id-ID')}</div>
              </div>
              <span className="text-xs font-semibold bg-green-100 text-good px-2 py-1 rounded">OPEN</span>
            </div>

            <h3 className="font-semibold text-sm text-ink mb-2">Catat Pembayaran</h3>
            <form action={recordPayment} className="grid grid-cols-2 gap-3 mb-4">
              <input type="hidden" name="shift_id" value={s.id} />
              <div className="col-span-2">
                <label className="block text-xs text-slate mb-1">Tamu (opsional)</label>
                <select name="reservation_id" className="w-full border border-line rounded px-2 py-1.5 text-sm">
                  <option value="">— Tanpa reservasi (walk-in/lainnya) —</option>
                  {inHouse?.map((r: any) => (
                    <option key={r.id} value={r.id}>{r.guests?.full_name} — Kamar {r.rooms?.room_number}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate mb-1">Jumlah (Rp)</label>
                <input type="number" name="amount" required className="w-full border border-line rounded px-2 py-1.5 text-sm" />
              </div>
              <div>
                <label className="block text-xs text-slate mb-1">Metode</label>
                <select name="method" className="w-full border border-line rounded px-2 py-1.5 text-sm">
                  <option value="cash">Cash</option>
                  <option value="card">Kartu</option>
                  <option value="bank_transfer">Transfer</option>
                  <option value="city_ledger">City Ledger</option>
                  <option value="ewallet">E-Wallet</option>
                  <option value="qris">QRIS</option>
                </select>
              </div>
              <div className="col-span-2">
                <button className="text-sm bg-ink text-white px-4 py-1.5 rounded font-semibold">+ Catat Pembayaran</button>
              </div>
            </form>

            <details>
              <summary className="text-sm font-semibold text-ink cursor-pointer">Tutup Shift Ini</summary>
              <form action={closeShift.bind(null, s.id)} className="grid grid-cols-2 gap-3 pt-3">
                <div>
                  <label className="block text-xs text-slate mb-1">Kas Fisik Akhir (Rp)</label>
                  <input type="number" name="closing_cash" required className="w-full border border-line rounded px-2 py-1.5 text-sm" />
                </div>
                <div>
                  <label className="block text-xs text-slate mb-1">Catatan (opsional)</label>
                  <input name="notes" className="w-full border border-line rounded px-2 py-1.5 text-sm" />
                </div>
                <div className="col-span-2">
                  <button className="text-sm bg-bad text-white px-4 py-1.5 rounded font-semibold">Tutup Shift & Buat Laporan</button>
                </div>
              </form>
            </details>
          </div>
        ))}

        <h2 className="font-semibold text-ink mb-3">Riwayat Shift Ditutup</h2>
        <div className="bg-white rounded-lg border border-line divide-y divide-line">
          {recentClosed?.map((s: any) => (
            <div key={s.id} className="px-4 py-3 flex justify-between text-sm">
              <div>
                <div className="font-medium text-ink">{s.shift_name} — {s.profiles?.full_name}</div>
                <div className="text-xs text-slate">{new Date(s.closed_at).toLocaleString('id-ID')}</div>
              </div>
              <div className="text-right">
                <div>Modal: Rp {Number(s.opening_cash).toLocaleString('id-ID')}</div>
                <div>Akhir: Rp {Number(s.closing_cash).toLocaleString('id-ID')}</div>
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
