import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import { receiveCardDeposit, settleCardDeposit } from './actions';

function rp(n: any) {
  return `Rp ${Math.round(Number(n ?? 0)).toLocaleString('id-ID')}`;
}

const STATUS_META: Record<string, { label: string; style: string }> = {
  held: { label: 'Ditahan', style: 'bg-amber-100 text-amber-800' },
  refunded: { label: 'Dikembalikan', style: 'bg-green-100 text-good' },
  forfeited: { label: 'Hangus (Denda)', style: 'bg-red-100 text-bad' }
};

export default async function RoomCardDepositPage({ searchParams }: { searchParams: { status?: string } }) {
  const profile = await getProfile();
  const supabase = createClient();

  const statusFilter = ['held', 'refunded', 'forfeited'].includes(searchParams?.status ?? '') ? searchParams!.status! : '';

  const { data: rooms } = await supabase.from('rooms').select('id, room_number').order('room_number');

  let query = supabase
    .from('room_card_deposit')
    .select('*, rooms(room_number), profiles:received_by(full_name)')
    .order('received_at', { ascending: false })
    .limit(200);
  if (statusFilter) query = query.eq('status', statusFilter);
  const { data: deposits } = await query;

  // Total ringkasan selalu dihitung dari seluruh data (tidak terpengaruh filter tampilan)
  const { data: allDeposits } = await supabase.from('room_card_deposit').select('deposit_amount, status');
  const sum = (st: string) => (allDeposits ?? []).filter((d: any) => d.status === st).reduce((s: number, d: any) => s + Number(d.deposit_amount), 0);

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-4xl">
        <h1 className="font-display text-2xl text-ink mb-1">💳 Room Card Deposit Report</h1>
        <p className="text-slate text-sm mb-6">Deposit jaminan kartu kunci kamar: diterima saat check-in, dikembalikan saat kartu dikembalikan, atau hangus bila kartu hilang.</p>

        <div className="grid grid-cols-3 gap-4 mb-6">
          <div className="bg-white rounded-lg border-2 border-brass p-4">
            <div className="text-xs text-slate uppercase font-semibold">Sedang Ditahan</div>
            <div className="text-lg font-display text-brass mt-1">{rp(sum('held'))}</div>
          </div>
          <div className="bg-white rounded-lg border border-line p-4">
            <div className="text-xs text-slate uppercase font-semibold">Sudah Dikembalikan</div>
            <div className="text-lg font-display text-good mt-1">{rp(sum('refunded'))}</div>
          </div>
          <div className="bg-white rounded-lg border border-line p-4">
            <div className="text-xs text-slate uppercase font-semibold">Hangus (Pendapatan)</div>
            <div className="text-lg font-display text-ink mt-1">{rp(sum('forfeited'))}</div>
          </div>
        </div>

        <div className="bg-white rounded-lg border border-line p-5 mb-6">
          <h2 className="font-semibold text-ink text-sm mb-3">+ Terima Deposit Kartu</h2>
          {(!rooms || rooms.length === 0) ? (
            <p className="text-xs text-slate">Belum ada kamar terdaftar.</p>
          ) : (
            <form action={receiveCardDeposit} className="grid grid-cols-2 md:grid-cols-3 gap-3 items-end">
              <select name="room_id" required className="border border-line rounded px-2 py-1.5 text-sm">
                <option value="">Pilih kamar…</option>
                {rooms.map((r: any) => <option key={r.id} value={r.id}>Kamar {r.room_number}</option>)}
              </select>
              <input name="guest_name" placeholder="Nama tamu (kosong = otomatis jika in-house)" maxLength={120} className="border border-line rounded px-2 py-1.5 text-sm" />
              <input type="number" name="deposit_amount" min={1} step="1" placeholder="Jumlah (Rp)" required className="border border-line rounded px-2 py-1.5 text-sm" />
              <select name="method" defaultValue="cash" className="border border-line rounded px-2 py-1.5 text-sm">
                <option value="cash">Cash</option>
                <option value="card">Kartu</option>
                <option value="bank_transfer">Transfer Bank</option>
                <option value="ewallet">E-Wallet</option>
                <option value="qris">QRIS</option>
              </select>
              <input name="notes" placeholder="Catatan (opsional)" maxLength={200} className="border border-line rounded px-2 py-1.5 text-sm" />
              <button className="bg-ink text-white text-sm px-4 py-1.5 rounded font-semibold w-fit">Simpan Deposit</button>
            </form>
          )}
        </div>

        <form method="get" className="flex items-center gap-2 mb-4">
          <label className="text-xs text-slate font-semibold">Filter status:</label>
          <select name="status" defaultValue={statusFilter} className="border border-line rounded px-2 py-1.5 text-sm">
            <option value="">Semua</option>
            <option value="held">Ditahan</option>
            <option value="refunded">Dikembalikan</option>
            <option value="forfeited">Hangus</option>
          </select>
          <button className="text-xs font-semibold bg-white border border-line px-3 py-1.5 rounded">Terapkan</button>
        </form>

        <div className="bg-white rounded-lg border border-line overflow-hidden">
          <div className="px-4 py-3 font-semibold text-sm text-ink bg-mist">Daftar Deposit ({deposits?.length ?? 0})</div>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs uppercase text-slate">
                <th className="text-left px-4 py-2">Diterima</th>
                <th className="text-left px-4 py-2">Kamar / Tamu</th>
                <th className="text-right px-4 py-2">Jumlah</th>
                <th className="text-left px-4 py-2">Metode</th>
                <th className="text-left px-4 py-2">Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {deposits?.map((d: any) => (
                <tr key={d.id} className="border-t border-line">
                  <td className="px-4 py-2 text-xs">{new Date(d.received_at).toLocaleString('id-ID')}</td>
                  <td className="px-4 py-2">{d.rooms?.room_number} — {d.guest_name}</td>
                  <td className="px-4 py-2 text-right">{rp(d.deposit_amount)}</td>
                  <td className="px-4 py-2 text-slate">{d.method}</td>
                  <td className="px-4 py-2">
                    <span className={`text-xs font-semibold px-2 py-1 rounded ${STATUS_META[d.status]?.style}`}>{STATUS_META[d.status]?.label}</span>
                  </td>
                  <td className="px-4 py-2 text-right">
                    {d.status === 'held' && (
                      <div className="flex gap-1 justify-end">
                        <form action={settleCardDeposit.bind(null, d.id, 'refunded')}>
                          <button className="text-xs font-semibold text-good border border-good rounded px-2 py-1">Kembalikan</button>
                        </form>
                        <form action={settleCardDeposit.bind(null, d.id, 'forfeited')}>
                          <button className="text-xs font-semibold text-bad border border-bad rounded px-2 py-1">Hangus</button>
                        </form>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {(!deposits || deposits.length === 0) && (
                <tr><td colSpan={6} className="px-4 py-6 text-center text-slate text-xs">Belum ada data deposit kartu.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
