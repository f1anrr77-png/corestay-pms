import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import Link from 'next/link';
import { createVendor, createApInvoice, markApPaid } from './actions';

export default async function APPage() {
  const profile = await getProfile();
  const supabase = createClient();

  const { data: vendors } = await supabase.from('vendors').select('*').order('name');
  const { data: expenseAccounts } = await supabase
    .from('gl_accounts')
    .select('id, code, name')
    .in('account_type', ['expense', 'asset'])
    .order('code');
  const { data: invoices } = await supabase
    .from('ap_invoices')
    .select('*, vendors(name), gl_accounts(name)')
    .order('invoice_date', { ascending: false });

  const totalUnpaid = invoices?.filter((i: any) => i.status === 'unpaid').reduce((s: number, i: any) => s + Number(i.amount), 0) ?? 0;

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'finance'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8">
        <div className="flex items-center justify-between mb-1">
          <h1 className="font-display text-2xl text-ink">📤 Accounts Payable</h1>
          <Link href="/ap/print" className="text-sm font-semibold border border-line rounded px-3 py-1.5 text-ink">
            🖨️ Print Preview / PDF
          </Link>
        </div>
        <p className="text-slate text-sm mb-6">Tagihan dari vendor / supplier — otomatis ter-posting ke General Ledger</p>

        <div className="bg-white rounded-lg border border-line p-5 mb-6 inline-block">
          <div className="text-xs text-slate">Total Belum Dibayar</div>
          <div className="text-2xl font-semibold text-bad">Rp {totalUnpaid.toLocaleString('id-ID')}</div>
        </div>

        <div className="grid grid-cols-3 gap-6">
          <div className="col-span-2 bg-white rounded-lg border border-line overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-mist text-xs uppercase text-slate">
                <tr>
                  <th className="text-left px-4 py-2">Vendor</th>
                  <th className="text-left px-4 py-2">Akun Beban</th>
                  <th className="text-right px-4 py-2">Jumlah</th>
                  <th className="text-left px-4 py-2">Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {invoices?.map((i: any) => (
                  <tr key={i.id} className="border-t border-line">
                    <td className="px-4 py-2">
                      <div>{i.vendors?.name}</div>
                      <div className="text-xs text-slate">{i.invoice_no} · jth tempo {i.due_date}</div>
                    </td>
                    <td className="px-4 py-2 text-xs text-slate">{i.gl_accounts?.name ?? '—'}</td>
                    <td className="px-4 py-2 text-right">Rp {Number(i.amount).toLocaleString('id-ID')}</td>
                    <td className="px-4 py-2">
                      <span className={`text-xs font-semibold px-2 py-1 rounded ${i.status === 'paid' ? 'bg-green-100 text-good' : 'bg-amber-100 text-amber-800'}`}>
                        {i.status === 'paid' ? `Lunas (${i.payment_method})` : 'Belum Bayar'}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-right">
                      {i.status === 'unpaid' && (
                        <form action={markApPaid.bind(null, i.id)} className="flex gap-1 justify-end">
                          <select name="payment_method" className="border border-line rounded px-1.5 py-1 text-xs">
                            <option value="cash">Cash</option>
                            <option value="bank_transfer">Transfer</option>
                          </select>
                          <button className="text-xs font-semibold text-good border border-good rounded px-2 py-1">Bayar</button>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-6">
            <div className="bg-white rounded-lg border border-line p-5">
              <h2 className="font-semibold text-ink mb-3 text-sm">+ Tambah Vendor</h2>
              <form action={createVendor} className="space-y-2">
                <input name="name" placeholder="Nama vendor" required className="w-full border border-line rounded px-2 py-1.5 text-sm" />
                <input name="contact" placeholder="Kontak" className="w-full border border-line rounded px-2 py-1.5 text-sm" />
                <button className="bg-ink text-white text-xs px-3 py-1.5 rounded font-semibold">Simpan</button>
              </form>
            </div>

            <div className="bg-white rounded-lg border border-line p-5">
              <h2 className="font-semibold text-ink mb-3 text-sm">+ Tambah Invoice</h2>
              <form action={createApInvoice} className="space-y-2">
                <select name="vendor_id" required className="w-full border border-line rounded px-2 py-1.5 text-sm">
                  {vendors?.map((v: any) => <option key={v.id} value={v.id}>{v.name}</option>)}
                </select>
                <select name="expense_gl_account_id" required className="w-full border border-line rounded px-2 py-1.5 text-sm">
                  <option value="">Akun Beban/Aset…</option>
                  {expenseAccounts?.map((a: any) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
                </select>
                <input name="invoice_no" placeholder="No. Invoice" className="w-full border border-line rounded px-2 py-1.5 text-sm" />
                <input type="date" name="invoice_date" required defaultValue={new Date().toISOString().slice(0,10)} className="w-full border border-line rounded px-2 py-1.5 text-sm" />
                <input type="date" name="due_date" placeholder="Jatuh tempo" className="w-full border border-line rounded px-2 py-1.5 text-sm" />
                <input type="number" name="amount" placeholder="Jumlah (Rp)" required className="w-full border border-line rounded px-2 py-1.5 text-sm" />
                <button className="bg-ink text-white text-xs px-3 py-1.5 rounded font-semibold">Simpan Invoice</button>
              </form>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
