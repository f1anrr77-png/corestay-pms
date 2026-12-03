import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import { getReservationBalancesBulk } from '@/app/reservations/actions';

function rp(n: any) { return `Rp ${Math.round(Number(n ?? 0)).toLocaleString('id-ID')}`; }

export default async function GuestControlAccountPage() {
  const profile = await getProfile();
  const supabase = createClient();

  const { data: inHouse } = await supabase
    .from('reservations')
    .select('*, guests(full_name), rooms(room_number)')
    .eq('status', 'checked_in')
    .order('check_out_date');

  const balances = await getReservationBalancesBulk((inHouse ?? []).map((r: any) => r.id));
  const totalOutstanding = Object.values(balances).reduce((s, b) => s + b, 0);
  const totalGuests = inHouse?.length ?? 0;
  const guestsWithBalance = (inHouse ?? []).filter((r: any) => (balances[r.id] ?? 0) > 0).length;

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-3xl">
        <h1 className="font-display text-2xl text-ink mb-1">🗂️ Guest Controll Account</h1>
        <p className="text-slate text-sm mb-6">Kontrol total saldo seluruh tamu in-house saat ini — untuk rekonsiliasi neraca Guest Ledger</p>

        <div className="grid grid-cols-3 gap-4 mb-6">
          <div className="bg-white rounded-lg border border-line p-4 text-center">
            <div className="text-xs text-slate mb-1">Tamu In-House</div>
            <div className="font-display text-2xl text-ink">{totalGuests}</div>
          </div>
          <div className="bg-white rounded-lg border border-line p-4 text-center">
            <div className="text-xs text-slate mb-1">Punya Saldo Terhutang</div>
            <div className="font-display text-2xl text-bad">{guestsWithBalance}</div>
          </div>
          <div className="bg-white rounded-lg border border-line p-4 text-center">
            <div className="text-xs text-slate mb-1">Total Guest Ledger Balance</div>
            <div className="font-display text-2xl text-brass">{rp(totalOutstanding)}</div>
          </div>
        </div>

        <div className="bg-white rounded-lg border border-line overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-mist text-slate text-xs uppercase">
              <tr>
                <th className="text-left px-4 py-3">Kamar</th>
                <th className="text-left px-4 py-3">Tamu</th>
                <th className="text-left px-4 py-3">Check-out</th>
                <th className="text-right px-4 py-3">Saldo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {inHouse?.map((r: any) => (
                <tr key={r.id}>
                  <td className="px-4 py-3">{r.rooms?.room_number}</td>
                  <td className="px-4 py-3">{r.guests?.full_name}</td>
                  <td className="px-4 py-3">{r.check_out_date}</td>
                  <td className={`px-4 py-3 text-right font-semibold ${(balances[r.id] ?? 0) > 0 ? 'text-bad' : 'text-good'}`}>
                    {rp(balances[r.id] ?? 0)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-ink font-semibold">
              <tr><td colSpan={3} className="px-4 py-3">Total Guest Ledger</td><td className="px-4 py-3 text-right text-brass">{rp(totalOutstanding)}</td></tr>
            </tfoot>
          </table>
        </div>
      </main>
    </div>
  );
}
