import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import Link from 'next/link';
import { checkOutReservation, checkOutToCityLedger, getReservationBalancesBulk } from '../reservations/actions';

export default async function FrontDeskPage() {
  const profile = await getProfile();
  const supabase = createClient();
  const today = new Date().toISOString().slice(0, 10);

  // PERF FIX: arrivals / inHouse / arAccounts don't depend on each other, so run
  // them together instead of one-by-one. balances still runs after, since it
  // needs the list of inHouse reservation IDs first.
  const [{ data: arrivals }, { data: inHouse }, { data: arAccounts }] = await Promise.all([
    supabase
      .from('reservations')
      .select('*, guests(full_name, phone), rooms(room_number)')
      .eq('status', 'booked')
      .eq('check_in_date', today)
      .order('created_at'),
    supabase
      .from('reservations')
      .select('*, guests(full_name, phone), rooms(room_number)')
      .eq('status', 'checked_in')
      .order('check_out_date'),
    supabase.from('ar_accounts').select('id, company_name').order('company_name')
  ]);

  const balances = await getReservationBalancesBulk((inHouse ?? []).map((r: any) => r.id));

  const departuresToday = (inHouse ?? []).filter((r: any) => r.check_out_date === today);
  const stayingOn = (inHouse ?? []).filter((r: any) => r.check_out_date !== today);

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-4xl">
        <h1 className="font-display text-2xl text-ink mb-1">🪪 Check-In / Check-Out</h1>
        <p className="text-slate text-sm mb-6">Kedatangan hari ini, tamu in-house, dan keberangkatan — semua dalam satu tempat</p>

        {/* ARRIVALS TODAY */}
        <section className="mb-8" id="arrivals">
          <h2 className="font-semibold text-ink text-sm uppercase tracking-wide mb-3">📥 Kedatangan Hari Ini ({arrivals?.length ?? 0})</h2>
          <div className="bg-white rounded-lg border border-line divide-y divide-line">
            {arrivals?.map((r: any) => (
              <div key={r.id} className="flex items-center justify-between px-4 py-3">
                <div className="text-sm">
                  <div className="font-medium text-ink">{r.guests?.full_name}</div>
                  <div className="text-xs text-slate">Kamar {r.rooms?.room_number} · {r.guests?.phone}</div>
                </div>
                <Link
                  href={`/reservations/${r.id}/checkin`}
                  className="text-xs font-semibold bg-good text-white px-3 py-1.5 rounded"
                >
                  🪪 Proses Check-In
                </Link>
              </div>
            ))}
            {(!arrivals || arrivals.length === 0) && (
              <div className="px-4 py-6 text-center text-slate text-sm">Tidak ada kedatangan hari ini.</div>
            )}
          </div>
        </section>

        {/* GUEST IN-HOUSE */}
        <section className="mb-8" id="inhouse">
          <h2 className="font-semibold text-ink text-sm uppercase tracking-wide mb-3">🛌 Guest In-House ({inHouse?.length ?? 0})</h2>
          <div className="bg-white rounded-lg border border-line divide-y divide-line">
            {stayingOn.map((r: any) => (
              <div key={r.id} className="flex items-center justify-between px-4 py-3">
                <div className="text-sm">
                  <div className="font-medium text-ink">{r.guests?.full_name}</div>
                  <div className="text-xs text-slate">Kamar {r.rooms?.room_number} · s/d {r.check_out_date}</div>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`text-xs font-semibold ${balances[r.id] > 0 ? 'text-bad' : 'text-good'}`}>
                    {balances[r.id] > 0 ? `Rp ${Math.round(balances[r.id]).toLocaleString('id-ID')}` : 'Lunas'}
                  </span>
                  <Link href={`/billing/${r.id}`} className="text-xs font-semibold border border-line rounded px-3 py-1.5 text-ink">
                    Folio
                  </Link>
                </div>
              </div>
            ))}
            {stayingOn.length === 0 && (
              <div className="px-4 py-6 text-center text-slate text-sm">Tidak ada tamu in-house selain yang checkout hari ini.</div>
            )}
          </div>
        </section>

        {/* DEPARTURES TODAY / CHECK-OUT */}
        <section id="departures">
          <h2 className="font-semibold text-ink text-sm uppercase tracking-wide mb-3">📤 Keberangkatan Hari Ini ({departuresToday.length})</h2>
          <div className="bg-white rounded-lg border border-line divide-y divide-line">
            {departuresToday.map((r: any) => {
              const balance = balances[r.id] ?? 0;
              return (
                <div key={r.id} className="px-4 py-3">
                  <div className="flex items-center justify-between mb-1">
                    <div className="text-sm">
                      <div className="font-medium text-ink">{r.guests?.full_name}</div>
                      <div className="text-xs text-slate">Kamar {r.rooms?.room_number}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`text-xs font-semibold ${balance > 0 ? 'text-bad' : 'text-good'}`}>
                        {balance > 0 ? `Sisa Rp ${Math.round(balance).toLocaleString('id-ID')}` : 'Lunas'}
                      </span>
                      <Link href={`/billing/${r.id}`} className="text-xs font-semibold border border-line rounded px-3 py-1.5 text-ink">
                        Folio
                      </Link>
                      {balance <= 0 && (
                        <form action={checkOutReservation.bind(null, r.id, r.room_id)}>
                          <button className="text-xs font-semibold bg-bad text-white px-3 py-1.5 rounded">
                            Check-Out & Cetak Bill
                          </button>
                        </form>
                      )}
                    </div>
                  </div>
                  {balance > 0 && (
                    <form action={checkOutToCityLedger.bind(null, r.id, r.room_id)} className="flex gap-2 mt-2">
                      <select name="ar_account_id" required className="flex-1 border border-line rounded px-2 py-1 text-xs">
                        <option value="">Pindahkan sisa ke City Ledger…</option>
                        {arAccounts?.map((a: any) => <option key={a.id} value={a.id}>{a.company_name}</option>)}
                      </select>
                      <button className="text-xs font-semibold bg-brass text-white px-3 py-1 rounded whitespace-nowrap">
                        Checkout ke City Ledger
                      </button>
                    </form>
                  )}
                </div>
              );
            })}
            {departuresToday.length === 0 && (
              <div className="px-4 py-6 text-center text-slate text-sm">Tidak ada keberangkatan hari ini.</div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
