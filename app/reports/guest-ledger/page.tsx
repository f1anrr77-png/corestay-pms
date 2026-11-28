import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';

function rp(n: any) {
  return `Rp ${Math.round(Number(n ?? 0)).toLocaleString('id-ID')}`;
}

export default async function GuestLedgerPage({ searchParams }: { searchParams: { start?: string; end?: string } }) {
  const profile = await getProfile();
  const supabase = createClient();

  const today = new Date().toISOString().slice(0, 10);
  const start = searchParams?.start || today;
  const end = searchParams?.end || today;

  const [{ data: folio }, { data: pays }] = await Promise.all([
    supabase
      .from('folio_items')
      .select('id, reservation_id, transaction_date, description, amount, service_amount, tax_amount, revenue_accounts(name)')
      .not('reservation_id', 'is', null)
      .gte('transaction_date', start)
      .lte('transaction_date', end),
    supabase
      .from('payments')
      .select('id, reservation_id, transaction_date, amount, method')
      .not('reservation_id', 'is', null)
      .gte('transaction_date', start)
      .lte('transaction_date', end)
  ]);

  type Entry = { date: string; desc: string; debit: number; credit: number };
  const byRes = new Map<string, Entry[]>();
  const push = (id: string, e: Entry) => {
    if (!byRes.has(id)) byRes.set(id, []);
    byRes.get(id)!.push(e);
  };
  for (const f of folio ?? []) {
    push(f.reservation_id as string, {
      date: f.transaction_date,
      desc: `${(f as any).revenue_accounts?.name ?? 'Charge'}${f.description ? ` — ${f.description}` : ''}`,
      debit: Number(f.amount) + Number(f.service_amount) + Number(f.tax_amount),
      credit: 0
    });
  }
  for (const p of pays ?? []) {
    push(p.reservation_id as string, { date: p.transaction_date, desc: `Pembayaran (${p.method})`, debit: 0, credit: Number(p.amount) });
  }

  const resIds = Array.from(byRes.keys());
  const { data: reservations } = resIds.length
    ? await supabase.from('reservations').select('id, status, guests(full_name), rooms(room_number)').in('id', resIds)
    : { data: [] as any[] };

  const resMap = new Map((reservations ?? []).map((r: any) => [r.id, r]));
  const guests = resIds
    .map((id) => {
      const entries = byRes.get(id)!.sort((a, b) => (a.date > b.date ? 1 : a.date < b.date ? -1 : a.debit > 0 ? -1 : 1));
      const debit = entries.reduce((s, e) => s + e.debit, 0);
      const credit = entries.reduce((s, e) => s + e.credit, 0);
      return { id, res: resMap.get(id) as any, entries, debit, credit };
    })
    .sort((a, b) => (a.res?.rooms?.room_number ?? '').localeCompare(b.res?.rooms?.room_number ?? ''));

  const totalDebit = guests.reduce((s, g) => s + g.debit, 0);
  const totalCredit = guests.reduce((s, g) => s + g.credit, 0);

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-4xl">
        <h1 className="font-display text-2xl text-ink mb-1">📒 Guest Ledger Report</h1>
        <p className="text-slate text-sm mb-6">Buku besar tamu: seluruh tagihan (debit) dan pembayaran (kredit) per tamu pada periode terpilih, termasuk yang sudah check-out.</p>

        <form method="get" className="flex gap-3 items-end mb-6 bg-white border border-line rounded-lg p-4">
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

        <div className="grid grid-cols-3 gap-4 mb-6">
          <div className="bg-white rounded-lg border border-line p-4">
            <div className="text-xs text-slate uppercase font-semibold">Total Debit</div>
            <div className="text-lg font-display text-ink mt-1">{rp(totalDebit)}</div>
          </div>
          <div className="bg-white rounded-lg border border-line p-4">
            <div className="text-xs text-slate uppercase font-semibold">Total Kredit</div>
            <div className="text-lg font-display text-good mt-1">{rp(totalCredit)}</div>
          </div>
          <div className="bg-white rounded-lg border-2 border-brass p-4">
            <div className="text-xs text-slate uppercase font-semibold">Net Mutasi</div>
            <div className="text-lg font-display text-brass mt-1">{rp(totalDebit - totalCredit)}</div>
          </div>
        </div>

        <div className="space-y-4">
          {guests.map((g) => (
            <div key={g.id} className="bg-white rounded-lg border border-line overflow-hidden">
              <div className="px-4 py-3 font-semibold text-sm text-ink bg-mist flex justify-between">
                <span>{g.res?.rooms?.room_number ?? '—'} — {g.res?.guests?.full_name ?? 'Tamu'}</span>
                <span className="text-xs text-slate font-normal">{g.res?.status}</span>
              </div>
              <table className="w-full text-xs">
                <thead>
                  <tr className="uppercase text-slate">
                    <th className="text-left px-4 py-1.5">Tanggal</th>
                    <th className="text-left px-4 py-1.5">Keterangan</th>
                    <th className="text-right px-4 py-1.5">Debit</th>
                    <th className="text-right px-4 py-1.5">Kredit</th>
                  </tr>
                </thead>
                <tbody>
                  {g.entries.map((e, i) => (
                    <tr key={i} className="border-t border-line">
                      <td className="px-4 py-1.5">{e.date}</td>
                      <td className="px-4 py-1.5">{e.desc}</td>
                      <td className="px-4 py-1.5 text-right">{e.debit ? rp(e.debit) : ''}</td>
                      <td className="px-4 py-1.5 text-right text-good">{e.credit ? rp(e.credit) : ''}</td>
                    </tr>
                  ))}
                  <tr className="border-t-2 border-ink font-bold">
                    <td className="px-4 py-1.5" colSpan={2}>Saldo periode: {rp(g.debit - g.credit)}</td>
                    <td className="px-4 py-1.5 text-right">{rp(g.debit)}</td>
                    <td className="px-4 py-1.5 text-right">{rp(g.credit)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          ))}
          {guests.length === 0 && (
            <div className="bg-white rounded-lg border border-line p-8 text-center text-slate text-sm">Tidak ada transaksi tamu pada periode ini.</div>
          )}
        </div>
      </main>
    </div>
  );
}
