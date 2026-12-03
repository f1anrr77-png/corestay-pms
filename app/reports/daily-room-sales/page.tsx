import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';

function rp(n: any) { return `Rp ${Math.round(Number(n ?? 0)).toLocaleString('id-ID')}`; }

export default async function DailyRoomSalesReportPage({ searchParams }: { searchParams: { date?: string } }) {
  const profile = await getProfile();
  const supabase = createClient();
  const date = searchParams?.date || new Date().toISOString().slice(0, 10);

  const { data: roomRevAccount } = await supabase.from('revenue_accounts').select('id').eq('code', 'ROOM_REV').single();

  const { data: items } = await supabase
    .from('folio_items')
    .select('*, reservations(guests(full_name), rooms(room_number, room_types(name)))')
    .eq('transaction_date', date)
    .eq('revenue_account_id', roomRevAccount?.id ?? '')
    .order('created_at');

  const nett = (items ?? []).reduce((s, i) => s + Number(i.amount), 0);
  const service = (items ?? []).reduce((s, i) => s + Number(i.service_amount), 0);
  const tax = (items ?? []).reduce((s, i) => s + Number(i.tax_amount), 0);

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-3xl">
        <h1 className="font-display text-2xl text-ink mb-1">🛏️ Daily Room Sales Report</h1>
        <p className="text-slate text-sm mb-6">Rincian penjualan kamar per tanggal</p>

        <form method="get" className="flex gap-2 mb-6">
          <input type="date" name="date" defaultValue={date} className="border border-line rounded px-3 py-2 text-sm" />
          <button className="bg-ink text-white text-sm px-4 py-2 rounded font-semibold">Tampilkan</button>
        </form>

        <div className="bg-white rounded-lg border border-line overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-mist text-slate text-xs uppercase">
              <tr>
                <th className="text-left px-4 py-3">Kamar</th>
                <th className="text-left px-4 py-3">Tamu</th>
                <th className="text-right px-4 py-3">Rate</th>
                <th className="text-right px-4 py-3">Service</th>
                <th className="text-right px-4 py-3">Tax</th>
                <th className="text-right px-4 py-3">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {items?.map((it: any) => (
                <tr key={it.id}>
                  <td className="px-4 py-3">{it.reservations?.rooms?.room_number} <span className="text-xs text-slate">({it.reservations?.rooms?.room_types?.name})</span></td>
                  <td className="px-4 py-3">{it.reservations?.guests?.full_name}</td>
                  <td className="px-4 py-3 text-right">{rp(it.amount)}</td>
                  <td className="px-4 py-3 text-right">{rp(it.service_amount)}</td>
                  <td className="px-4 py-3 text-right">{rp(it.tax_amount)}</td>
                  <td className="px-4 py-3 text-right font-semibold">{rp(Number(it.amount) + Number(it.service_amount) + Number(it.tax_amount))}</td>
                </tr>
              ))}
              {(!items || items.length === 0) && (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-slate text-sm">Belum ada room charge di tanggal ini.</td></tr>
              )}
            </tbody>
            <tfoot className="border-t-2 border-ink font-semibold">
              <tr>
                <td colSpan={2} className="px-4 py-3">Total ({items?.length ?? 0} kamar)</td>
                <td className="px-4 py-3 text-right">{rp(nett)}</td>
                <td className="px-4 py-3 text-right">{rp(service)}</td>
                <td className="px-4 py-3 text-right">{rp(tax)}</td>
                <td className="px-4 py-3 text-right text-brass">{rp(nett + service + tax)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </main>
    </div>
  );
}
