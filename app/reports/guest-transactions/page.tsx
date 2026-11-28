import Link from 'next/link';
import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';

function rp(n: any) {
  return `Rp ${Math.round(Number(n ?? 0)).toLocaleString('id-ID')}`;
}

export default async function GuestTransactionsPage({
  searchParams
}: {
  searchParams: { sort?: string; start?: string; end?: string };
}) {
  const profile = await getProfile();
  const supabase = createClient();

  const sort = searchParams?.sort === 'cashier' ? 'cashier' : 'room';
  const today = new Date().toISOString().slice(0, 10);
  const start = searchParams?.start || today;
  const end = searchParams?.end || today;

  const { data: items } = await supabase
    .from('folio_items')
    .select('id, transaction_date, description, qty, amount, service_amount, tax_amount, created_at, revenue_accounts(name), profiles(full_name), reservations(guests(full_name), rooms(room_number))')
    .gte('transaction_date', start)
    .lte('transaction_date', end)
    .order('created_at');

  type Row = { id: string; date: string; time: string; room: string; guest: string; cashier: string; account: string; desc: string; total: number };
  const rows: Row[] = (items ?? []).map((i: any) => ({
    id: i.id,
    date: i.transaction_date,
    time: i.created_at ? new Date(i.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '',
    room: i.reservations?.rooms?.room_number ?? '—',
    guest: i.reservations?.guests?.full_name ?? '(Non-folio)',
    cashier: i.profiles?.full_name ?? 'Sistem / Auto-post',
    account: i.revenue_accounts?.name ?? '—',
    desc: i.description ?? '',
    total: Number(i.amount) + Number(i.service_amount) + Number(i.tax_amount)
  }));

  const groups = new Map<string, Row[]>();
  for (const r of rows) {
    const key = sort === 'room' ? r.room : r.cashier;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(r);
  }
  const sortedGroups = Array.from(groups.entries()).sort((a, b) => a[0].localeCompare(b[0], 'id', { numeric: true }));
  const grandTotal = rows.reduce((s, r) => s + r.total, 0);

  const qs = (s: string) => `?sort=${s}&start=${start}&end=${end}`;

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-5xl">
        <h1 className="font-display text-2xl text-ink mb-1">
          🧾 Guest Transaction Report — Sort By {sort === 'room' ? 'Room' : 'Cashier'}
        </h1>
        <p className="text-slate text-sm mb-6">Seluruh transaksi tagihan tamu pada periode terpilih, dikelompokkan per {sort === 'room' ? 'nomor kamar' : 'petugas kasir yang memposting'}.</p>

        <form method="get" className="flex gap-3 items-end mb-4 bg-white border border-line rounded-lg p-4">
          <input type="hidden" name="sort" value={sort} />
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

        <div className="flex gap-2 mb-6 text-sm">
          <Link href={qs('room')} className={`px-3 py-1.5 rounded border ${sort === 'room' ? 'bg-ink text-white border-ink' : 'bg-white border-line text-slate'}`}>Sort by Room</Link>
          <Link href={qs('cashier')} className={`px-3 py-1.5 rounded border ${sort === 'cashier' ? 'bg-ink text-white border-ink' : 'bg-white border-line text-slate'}`}>Sort by Cashier</Link>
        </div>

        <div className="space-y-4">
          {sortedGroups.map(([key, list]) => {
            const subtotal = list.reduce((s, r) => s + r.total, 0);
            return (
              <div key={key} className="bg-white rounded-lg border border-line overflow-hidden">
                <div className="px-4 py-3 font-semibold text-sm text-ink bg-mist flex justify-between">
                  <span>{sort === 'room' ? `Kamar ${key}` : `👤 ${key}`}</span>
                  <span className="text-xs text-slate font-normal">{list.length} transaksi</span>
                </div>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="uppercase text-slate">
                      <th className="text-left px-4 py-1.5">Tgl / Jam</th>
                      <th className="text-left px-4 py-1.5">{sort === 'room' ? 'Tamu' : 'Kamar / Tamu'}</th>
                      <th className="text-left px-4 py-1.5">Akun</th>
                      <th className="text-left px-4 py-1.5">Keterangan</th>
                      {sort === 'room' && <th className="text-left px-4 py-1.5">Kasir</th>}
                      <th className="text-right px-4 py-1.5">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((r) => (
                      <tr key={r.id} className="border-t border-line">
                        <td className="px-4 py-1.5">{r.date} {r.time}</td>
                        <td className="px-4 py-1.5">{sort === 'room' ? r.guest : `${r.room} — ${r.guest}`}</td>
                        <td className="px-4 py-1.5">{r.account}</td>
                        <td className="px-4 py-1.5 text-slate">{r.desc}</td>
                        {sort === 'room' && <td className="px-4 py-1.5 text-slate">{r.cashier}</td>}
                        <td className="px-4 py-1.5 text-right">{rp(r.total)}</td>
                      </tr>
                    ))}
                    <tr className="border-t-2 border-ink font-bold">
                      <td className="px-4 py-1.5" colSpan={sort === 'room' ? 5 : 4}>Subtotal</td>
                      <td className="px-4 py-1.5 text-right">{rp(subtotal)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            );
          })}
          {sortedGroups.length === 0 && (
            <div className="bg-white rounded-lg border border-line p-8 text-center text-slate text-sm">Tidak ada transaksi pada periode ini.</div>
          )}
        </div>

        {rows.length > 0 && (
          <div className="mt-4 bg-white rounded-lg border-2 border-brass p-4 flex justify-between font-bold">
            <span>GRAND TOTAL ({rows.length} transaksi)</span>
            <span className="text-brass">{rp(grandTotal)}</span>
          </div>
        )}
      </main>
    </div>
  );
}
