import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import { addOrderItem, removeOrderItem, settlePayNow, settleChargeToRoom, settleChargeToAR } from '../../actions';

export default async function FnbOrderPage({ params }: { params: { orderId: string } }) {
  const profile = await getProfile();
  const supabase = createClient();
  const orderId = params.orderId;

  const { data: order } = await supabase
    .from('fnb_orders')
    .select('*, reservations(rooms(room_number), guests(full_name))')
    .eq('id', orderId)
    .single();

  const { data: items } = await supabase
    .from('fnb_order_items')
    .select('*, fnb_menu_items(name, price, tax_rate, service_rate)')
    .eq('order_id', orderId);

  const { data: menuItems } = await supabase
    .from('fnb_menu_items')
    .select('id, name, price, outlet')
    .eq('is_active', true)
    .order('name');

  const { data: openShifts } = await supabase.from('shifts').select('id, shift_name').eq('status', 'open');
  const { data: inHouse } = await supabase
    .from('reservations')
    .select('id, rooms(room_number), guests(full_name)')
    .eq('status', 'checked_in');
  const { data: arAccounts } = await supabase.from('ar_accounts').select('id, company_name').order('company_name');

  let subtotal = 0, service = 0, tax = 0;
  for (const i of items ?? []) {
    const gross = Number(i.qty) * Number(i.unit_price);
    const svc = gross * (Number(i.fnb_menu_items?.service_rate ?? 0) / 100);
    const tx = (gross + svc) * (Number(i.fnb_menu_items?.tax_rate ?? 0) / 100);
    subtotal += gross;
    service += svc;
    tax += tx;
  }
  const total = subtotal + service + tax;
  const isOpen = order?.status === 'open';

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'fnb'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-2xl">
        <h1 className="font-display text-2xl text-ink mb-1">🧾 {order?.order_number} — {order?.outlet}</h1>
        <p className="text-slate text-sm mb-6">
          {order?.reservations ? `Kamar ${order.reservations.rooms?.room_number} — ${order.reservations.guests?.full_name}` : order?.guest_name || 'Walk-in'}
          {order?.table_number ? ` · Meja ${order.table_number}` : ''} · Status: <strong>{order?.status}</strong>
        </p>

        <div className="bg-white rounded-lg border border-line mb-6">
          <table className="w-full text-sm">
            <thead className="bg-mist text-xs uppercase text-slate">
              <tr>
                <th className="text-left px-4 py-2">Item</th>
                <th className="text-right px-4 py-2">Qty</th>
                <th className="text-right px-4 py-2">Harga</th>
                <th className="text-right px-4 py-2">Subtotal</th>
                {isOpen && <th></th>}
              </tr>
            </thead>
            <tbody>
              {items?.map((i: any) => (
                <tr key={i.id} className="border-t border-line">
                  <td className="px-4 py-2">{i.fnb_menu_items?.name}</td>
                  <td className="px-4 py-2 text-right">{i.qty}</td>
                  <td className="px-4 py-2 text-right">Rp {Number(i.unit_price).toLocaleString('id-ID')}</td>
                  <td className="px-4 py-2 text-right">Rp {(i.qty * i.unit_price).toLocaleString('id-ID')}</td>
                  {isOpen && (
                    <td className="px-4 py-2 text-right">
                      <form action={removeOrderItem.bind(null, orderId, i.id)}>
                        <button className="text-xs text-bad underline">Hapus</button>
                      </form>
                    </td>
                  )}
                </tr>
              ))}
              {(!items || items.length === 0) && (
                <tr><td colSpan={5} className="px-4 py-6 text-center text-slate text-sm">Belum ada item.</td></tr>
              )}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-line"><td colSpan={3} className="px-4 py-1.5">Subtotal</td><td className="px-4 py-1.5 text-right">Rp {subtotal.toLocaleString('id-ID')}</td></tr>
              <tr><td colSpan={3} className="px-4 py-1.5">Service</td><td className="px-4 py-1.5 text-right">Rp {service.toLocaleString('id-ID')}</td></tr>
              <tr><td colSpan={3} className="px-4 py-1.5">Tax</td><td className="px-4 py-1.5 text-right">Rp {tax.toLocaleString('id-ID')}</td></tr>
              <tr className="font-bold border-t border-ink"><td colSpan={3} className="px-4 py-2">Total</td><td className="px-4 py-2 text-right">Rp {total.toLocaleString('id-ID')}</td></tr>
            </tfoot>
          </table>
        </div>

        {isOpen && (
          <>
            <div className="bg-white rounded-lg border border-line p-5 mb-6">
              <h2 className="font-semibold text-ink mb-3 text-sm">+ Tambah Item</h2>
              <form action={addOrderItem.bind(null, orderId)} className="flex gap-2">
                <select name="menu_item_id" required className="flex-1 border border-line rounded px-3 py-2 text-sm">
                  {menuItems?.map((m: any) => (
                    <option key={m.id} value={m.id}>{m.name} — Rp {Number(m.price).toLocaleString('id-ID')}</option>
                  ))}
                </select>
                <input type="number" name="qty" defaultValue={1} min={1} className="w-20 border border-line rounded px-3 py-2 text-sm" />
                <button className="bg-ink text-white text-sm px-4 py-2 rounded font-semibold">+ Tambah</button>
              </form>
            </div>

            <div className="grid grid-cols-3 gap-4">
              <div className="bg-white rounded-lg border border-line p-4">
                <h3 className="font-semibold text-sm text-ink mb-2">💵 Bayar Langsung</h3>
                {(!openShifts || openShifts.length === 0) ? (
                  <p className="text-xs text-bad">Buka shift kasir dulu.</p>
                ) : (
                  <form action={settlePayNow.bind(null, orderId)} className="space-y-2">
                    <select name="shift_id" required className="w-full border border-line rounded px-2 py-1.5 text-xs">
                      {openShifts.map((s: any) => <option key={s.id} value={s.id}>{s.shift_name}</option>)}
                    </select>
                    <select name="method" className="w-full border border-line rounded px-2 py-1.5 text-xs">
                      <option value="cash">Cash</option>
                      <option value="card">Kartu</option>
                      <option value="qris">QRIS</option>
                      <option value="ewallet">E-Wallet</option>
                    </select>
                    <button className="w-full bg-good text-white text-xs font-semibold py-1.5 rounded">Selesaikan</button>
                  </form>
                )}
              </div>

              <div className="bg-white rounded-lg border border-line p-4">
                <h3 className="font-semibold text-sm text-ink mb-2">🛌 Charge to Room</h3>
                <form action={settleChargeToRoom.bind(null, orderId)} className="space-y-2">
                  <select name="reservation_id" required defaultValue={order?.reservation_id || ''} className="w-full border border-line rounded px-2 py-1.5 text-xs">
                    <option value="">Pilih kamar…</option>
                    {inHouse?.map((r: any) => (
                      <option key={r.id} value={r.id}>{r.rooms?.room_number} — {r.guests?.full_name}</option>
                    ))}
                  </select>
                  <button className="w-full bg-blue-600 text-white text-xs font-semibold py-1.5 rounded">Charge ke Folio</button>
                </form>
              </div>

              <div className="bg-white rounded-lg border border-line p-4">
                <h3 className="font-semibold text-sm text-ink mb-2">📇 City Ledger</h3>
                <form action={settleChargeToAR.bind(null, orderId)} className="space-y-2">
                  <select name="ar_account_id" required className="w-full border border-line rounded px-2 py-1.5 text-xs">
                    <option value="">Pilih perusahaan…</option>
                    {arAccounts?.map((a: any) => <option key={a.id} value={a.id}>{a.company_name}</option>)}
                  </select>
                  <button className="w-full bg-brass text-white text-xs font-semibold py-1.5 rounded">Charge ke AR</button>
                </form>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
