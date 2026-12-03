import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import { createMenuItem, toggleMenuItemActive } from '../actions';

export default async function FnbMenuPage() {
  const profile = await getProfile();
  const supabase = createClient();

  const { data: menuItems } = await supabase
    .from('fnb_menu_items')
    .select('*, revenue_accounts(name, department)')
    .order('outlet')
    .order('name');

  const { data: revenueAccounts } = await supabase
    .from('revenue_accounts')
    .select('id, name, department, category')
    .in('category', ['food', 'beverage', 'fb_sundry'])
    .order('sort_order');

  // TYPE FIX: sebelumnya Array.from(new Set(...)) menghasilkan unknown[] sehingga
  // `key={outlet}` gagal compile. Sekarang dibuat dengan loop biasa dan bertipe string[].
  const outlets: string[] = [];
  ((menuItems ?? []) as any[]).forEach((m: any) => {
    const o = String(m.outlet ?? '');
    if (!outlets.includes(o)) outlets.push(o);
  });

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'fnb'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-3xl">
        <h1 className="font-display text-2xl text-ink mb-1">🍽️ F&B Menu Master</h1>
        <p className="text-slate text-sm mb-6">Kelola menu Restaurant, Room Service, Bar/Lounge, dll</p>

        <div className="bg-white rounded-lg border border-line p-5 mb-6">
          <h2 className="font-semibold text-ink mb-3 text-sm">+ Tambah Menu Item</h2>
          <form action={createMenuItem} className="grid grid-cols-2 gap-3">
            <input name="name" placeholder="Nama item (Nasi Goreng, Cappuccino...)" required className="col-span-2 border border-line rounded px-3 py-2 text-sm" />
            <input name="outlet" placeholder="Outlet (Restaurant / Room Service / Bar)" required className="border border-line rounded px-3 py-2 text-sm" />
            <select name="revenue_account_id" required className="border border-line rounded px-3 py-2 text-sm">
              <option value="">Akun Revenue…</option>
              {revenueAccounts?.map((a: any) => (
                <option key={a.id} value={a.id}>{a.category} — {a.name}</option>
              ))}
            </select>
            <input type="number" name="price" placeholder="Harga (Rp)" required className="border border-line rounded px-3 py-2 text-sm" />
            <input type="number" name="service_rate" placeholder="Service (%)" defaultValue={0} className="border border-line rounded px-3 py-2 text-sm" />
            <input type="number" name="tax_rate" placeholder="Tax (%)" defaultValue={0} className="border border-line rounded px-3 py-2 text-sm" />
            <button className="col-span-2 bg-ink text-white text-sm px-4 py-2 rounded font-semibold w-fit">Simpan Menu Item</button>
          </form>
        </div>

        {outlets.map((outlet: string) => (
          <div key={outlet} className="bg-white rounded-lg border border-line overflow-hidden mb-6">
            <div className="px-4 py-3 font-semibold text-sm text-ink bg-mist">{outlet}</div>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs uppercase text-slate">
                  <th className="text-left px-4 py-2">Nama</th>
                  <th className="text-left px-4 py-2">Akun Revenue</th>
                  <th className="text-right px-4 py-2">Harga</th>
                  <th className="text-right px-4 py-2">Svc/Tax</th>
                  <th className="text-right px-4 py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {menuItems?.filter((m: any) => String(m.outlet ?? '') === outlet).map((m: any) => (
                  <tr key={m.id} className="border-t border-line">
                    <td className="px-4 py-2">{m.name}</td>
                    <td className="px-4 py-2 text-slate text-xs">{m.revenue_accounts?.name}</td>
                    <td className="px-4 py-2 text-right">Rp {Number(m.price).toLocaleString('id-ID')}</td>
                    <td className="px-4 py-2 text-right text-xs">{m.service_rate}% / {m.tax_rate}%</td>
                    <td className="px-4 py-2 text-right">
                      <form action={toggleMenuItemActive.bind(null, m.id, m.is_active)}>
                        <button className={`text-xs font-semibold px-2 py-1 rounded ${m.is_active ? 'bg-green-100 text-good' : 'bg-gray-100 text-slate'}`}>
                          {m.is_active ? 'Aktif' : 'Nonaktif'}
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </main>
    </div>
  );
}
