import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import Link from 'next/link';
import { checkOutReservation, checkOutToCityLedger, getReservationBalancesBulk, cancelReservation, markNoShow } from './actions';

export default async function ReservationsPage() {
  const profile = await getProfile();
  const supabase = createClient();

  const { data: reservations } = await supabase
    .from('reservations')
    .select('*, guests(full_name, phone), rooms(room_number)')
    .order('check_in_date', { ascending: false })
    .limit(50);

  const { data: arAccounts } = await supabase.from('ar_accounts').select('id, company_name').order('company_name');

  const checkedInIds = (reservations ?? []).filter((r: any) => r.status === 'checked_in').map((r: any) => r.id);
  const balances = await getReservationBalancesBulk(checkedInIds);

  const statusLabel: Record<string, string> = {
    booked: 'Booked',
    checked_in: 'Check-in',
    checked_out: 'Check-out',
    cancelled: 'Batal',
    no_show: 'No Show'
  };

  const statusColor: Record<string, string> = {
    booked: 'bg-amber-100 text-amber-800',
    checked_in: 'bg-green-100 text-green-800',
    checked_out: 'bg-gray-100 text-gray-600',
    cancelled: 'bg-red-100 text-red-700',
    no_show: 'bg-red-100 text-red-700'
  };

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="font-display text-2xl text-ink">📖 Reservasi</h1>
            <p className="text-slate text-sm">Booking, check-in, dan check-out tamu</p>
          </div>
          <Link href="/reservations/new" className="bg-ink text-white text-sm px-4 py-2 rounded font-semibold">
            + Booking Baru
          </Link>
        </div>

        <div className="bg-white rounded-lg border border-line overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-mist text-slate text-xs uppercase">
              <tr>
                <th className="text-left px-4 py-3">Tamu</th>
                <th className="text-left px-4 py-3">Kamar</th>
                <th className="text-left px-4 py-3">Check-in</th>
                <th className="text-left px-4 py-3">Check-out</th>
                <th className="text-left px-4 py-3">Status</th>
                <th className="text-right px-4 py-3">Saldo Folio</th>
                <th className="text-right px-4 py-3">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {reservations?.map((r: any) => {
                const balance = balances[r.id] ?? 0;
                return (
                  <tr key={r.id} className="border-t border-line">
                    <td className="px-4 py-3">
                      <div className="font-medium text-ink">{r.guests?.full_name}</div>
                      <div className="text-xs text-slate">{r.guests?.phone}</div>
                    </td>
                    <td className="px-4 py-3">{r.rooms?.room_number}</td>
                    <td className="px-4 py-3">{r.check_in_date}</td>
                    <td className="px-4 py-3">{r.check_out_date}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-1 rounded text-xs font-semibold ${statusColor[r.status]}`}>
                        {statusLabel[r.status]}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {r.status === 'checked_in' && (
                        <span className={balance > 0 ? 'text-bad font-semibold' : 'text-good'}>
                          {balance > 0 ? `Rp ${Math.round(balance).toLocaleString('id-ID')}` : 'Lunas ✓'}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right space-x-2">
                      {r.status === 'booked' && (
                        <>
                          <Link
                            href={`/reservations/${r.id}/checkin`}
                            className="inline-block text-xs font-semibold text-good border border-good rounded px-2 py-1"
                          >
                            🪪 Check-in
                          </Link>
                          <Link
                            href={`/billing/${r.id}`}
                            className="inline-block text-xs font-semibold text-brass border border-brass rounded px-2 py-1"
                          >
                            💰 Deposit
                          </Link>
                          <details className="inline-block text-left">
                            <summary className="text-xs font-semibold text-slate border border-line rounded px-2 py-1 cursor-pointer inline-block">
                              ⋯ Lainnya
                            </summary>
                            <div className="absolute bg-white border border-line rounded shadow-lg p-3 mt-1 w-60 z-10 space-y-3">
                              <form action={cancelReservation.bind(null, r.id)} className="space-y-1">
                                <label className="text-xs font-semibold text-bad block">Batalkan Reservasi</label>
                                <input name="reason" required placeholder="Alasan batal…" className="w-full border border-line rounded px-2 py-1 text-xs" />
                                <button className="w-full text-xs font-semibold bg-bad text-white rounded px-2 py-1">Batalkan</button>
                              </form>
                              <form action={markNoShow.bind(null, r.id)} className="space-y-1 border-t border-line pt-2">
                                <label className="text-xs font-semibold text-slate block">Tandai No Show</label>
                                <input name="reason" required placeholder="Keterangan…" className="w-full border border-line rounded px-2 py-1 text-xs" />
                                <button className="w-full text-xs font-semibold bg-slate text-white rounded px-2 py-1">Tandai No Show</button>
                              </form>
                            </div>
                          </details>
                        </>
                      )}
                      {r.status === 'checked_in' && (
                        <>
                          <Link href={`/billing/${r.id}`} className="text-xs font-semibold text-ink border border-line rounded px-2 py-1">
                            Folio
                          </Link>
                          {balance <= 0 ? (
                            <form action={checkOutReservation.bind(null, r.id, r.room_id)} className="inline">
                              <button className="text-xs font-semibold text-bad border border-bad rounded px-2 py-1">
                                Check-out
                              </button>
                            </form>
                          ) : (
                            <details className="inline-block text-left">
                              <summary className="text-xs font-semibold text-brass border border-brass rounded px-2 py-1 cursor-pointer inline-block">
                                Check-out (ada saldo) ⚠️
                              </summary>
                              <div className="absolute bg-white border border-line rounded shadow-lg p-3 mt-1 w-64 z-10">
                                <p className="text-xs text-slate mb-2">
                                  Saldo Rp {Math.round(balance).toLocaleString('id-ID')} belum lunas. Selesaikan di Folio, atau pindahkan ke City Ledger:
                                </p>
                                <form action={checkOutToCityLedger.bind(null, r.id, r.room_id)} className="space-y-2">
                                  <select name="ar_account_id" required className="w-full border border-line rounded px-2 py-1 text-xs">
                                    <option value="">Pilih perusahaan (AR)…</option>
                                    {arAccounts?.map((a: any) => (
                                      <option key={a.id} value={a.id}>{a.company_name}</option>
                                    ))}
                                  </select>
                                  <button className="w-full text-xs font-semibold bg-brass text-white rounded px-2 py-1.5">
                                    Checkout ke City Ledger
                                  </button>
                                </form>
                              </div>
                            </details>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
