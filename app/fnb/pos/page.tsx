import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import Link from 'next/link';
import { createOrder } from '../actions';

export default async function FnbPosPage({ searchParams }: { searchParams: { reservation_id?: string; outlet?: string } }) {
  const profile = await getProfile();
  const supabase = createClient();

  const { data: openOrders } = await supabase
    .from('fnb_orders')
    .select('*, reservations(rooms(room_number), guests(full_name))')
    .eq('status', 'open')
    .order('created_at', { ascending: false });

  const { data: recentSettled } = await supabase
    .from('fnb_orders')
    .select('*, reservations(rooms(room_number))')
    .neq('status', 'open')
    .order('settled_at', { ascending: false })
    .limit(15);

  const { data: inHouse } = await supabase
    .from('reservations')
    .select('id, rooms(room_number), guests(full_name)')
    .eq('status', 'checked_in');

  const statusMeta: Record<string, { label: string; color: string }> = {
    open: { label: 'Open', color: 'bg-amber-100 text-amber-800' },
    paid: { label: 'Lunas (Bayar Langsung)', color: 'bg-green-100 text-good' },
    charged_to_room: { label: 'Charge to Room', color: 'bg-blue-100 text-blue-800' },
    charged_to_ar: { label: 'City Ledger', color: 'bg-purple-100 text-purple-800' },
    cancelled: { label: 'Batal', color: 'bg-gray-100 text-slate' }
  };

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'fnb'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-3xl">
        <h1 className="font-display text-2xl text-ink mb-1">🧾 F&B Point of Sale</h1>
        <p className="text-slate text-sm mb-6">Order Restaurant, Room Service, Bar/Lounge — bisa dibayar langsung, charge ke kamar, atau City Ledger</p>

        <div className="bg-white rounded-lg border border-line p-5 mb-6">
          <h2 className="font-semibold text-ink mb-3 text-sm">+ Order Baru</h2>
          <form action={createOrder} className="grid grid-cols-2 gap-3">
            <input name="outlet" defaultValue={searchParams.outlet || ''} placeholder="Outlet (Restaurant/Room Service/Bar)" required className="col-span-2 border border-line rounded px-3 py-2 text-sm" />
            <input name="table_number" placeholder="No. Meja (opsional, untuk dine-in)" className="border border-line rounded px-3 py-2 text-sm" />
            <select name="reservation_id" defaultValue={searchParams.reservation_id || ''} className="border border-line rounded px-3 py-2 text-sm">
              <option value="">— Tanpa kamar (walk-in) —</option>
              {inHouse?.map((r: any) => (
                <option key={r.id} value={r.id}>{r.rooms?.room_number} — {r.guests?.full_name}</option>
              ))}
            </select>
            <input name="guest_name" placeholder="Nama tamu walk-in (kalau bukan tamu menginap)" className="col-span-2 border border-line rounded px-3 py-2 text-sm" />
            <button className="col-span-2 bg-ink text-white text-sm px-4 py-2 rounded font-semibold w-fit">Mulai Order</button>
          </form>
        </div>

        <h2 className="font-semibold text-ink mb-3">Order Berjalan ({openOrders?.length ?? 0})</h2>
        <div className="bg-white rounded-lg border border-line divide-y divide-line mb-6">
          {openOrders?.map((o: any) => (
            <Link key={o.id} href={`/fnb/pos/${o.id}`} className="flex justify-between items-center px-4 py-3 hover:bg-mist">
              <div className="text-sm">
                <div className="font-medium text-ink">{o.order_number} — {o.outlet}{o.table_number ? ` (Meja ${o.table_number})` : ''}</div>
                <div className="text-xs text-slate">
                  {o.reservations ? `Kamar ${o.reservations.rooms?.room_number} — ${o.reservations.guests?.full_name}` : o.guest_name || 'Walk-in'}
                </div>
              </div>
              <span className="text-xs font-semibold text-ink">Buka →</span>
            </Link>
          ))}
          {(!openOrders || openOrders.length === 0) && (
            <div className="px-4 py-6 text-center text-slate text-sm">Tidak ada order berjalan.</div>
          )}
        </div>

        <h2 className="font-semibold text-ink mb-3">Riwayat Terbaru</h2>
        <div className="bg-white rounded-lg border border-line divide-y divide-line">
          {recentSettled?.map((o: any) => (
            <div key={o.id} className="flex justify-between items-center px-4 py-3 text-sm">
              <div>
                <div className="font-medium text-ink">{o.order_number} — {o.outlet}</div>
                <div className="text-xs text-slate">{o.reservations?.rooms?.room_number ? `Kamar ${o.reservations.rooms.room_number}` : o.guest_name || 'Walk-in'}</div>
              </div>
              <div className="text-right">
                <div className="font-semibold">Rp {Number(o.total).toLocaleString('id-ID')}</div>
                <span className={`text-[11px] font-semibold px-2 py-0.5 rounded ${statusMeta[o.status]?.color}`}>
                  {statusMeta[o.status]?.label}
                </span>
              </div>
            </div>
          ))}
          {(!recentSettled || recentSettled.length === 0) && (
            <div className="px-4 py-6 text-center text-slate text-sm">Belum ada riwayat.</div>
          )}
        </div>
      </main>
    </div>
  );
}
