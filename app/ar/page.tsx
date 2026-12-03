import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import Link from 'next/link';
import { createArAccount, createArInvoice, markArPaid } from './actions';

export default async function ARPage() {
  const profile = await getProfile();
  const supabase = createClient();

  const { data: accounts } = await supabase.from('ar_accounts').select('*').order('company_name');
  const { data: revenueAccounts } = await supabase
    .from('revenue_accounts')
    .select('id, name, department, category')
    .order('sort_order');
  // Hanya invoice yang SUDAH di-approve yang dianggap piutang resmi di sini.
  // Yang masih pending menunggu review di menu "Kontrol Approve AR".
  const { data: invoices } = await supabase
    .from('ar_invoices')
    .select('*, ar_accounts(company_name), revenue_accounts(name)')
    .eq('approval_status', 'approved')
    .order('invoice_date', { ascending: false });

  const { count: pendingCount } = await supabase
    .from('ar_invoices')
    .select('id', { count: 'exact', head: true })
    .eq('approval_status', 'pending');

  const totalUnpaid = invoices?.filter((i: any) => i.status === 'unpaid').reduce((s: number, i: any) => s + Number(i.amount), 0) ?? 0;

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'finance'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8">
        <div className="flex items-center justify-between mb-1">
          <h1 className="font-display text-2xl text-ink">📥 Accounts Receivable</h1>
          <div className="flex gap-2">
            <Link href="/ar/approval" className="text-sm font-semibold border border-line rounded px-3 py-1.5 text-ink">
              ✅ Kontrol Approve AR {pendingCount ? <span className="ml-1 bg-bad text-white rounded-full px-2 py-0.5 text-xs">{pendingCount}</span> : null}
            </Link>
            <Link href="/ar/print" className="text-sm font-semibold border border-line rounded px-3 py-1.5 text-ink">
              🖨️ Print Preview / PDF
            </Link>
          </div>
        </div>
        <p className="text-slate text-sm mb-6">Piutang dari perusahaan / city ledger — otomatis ter-posting ke General Ledger (hanya yang sudah di-approve)</p>

        {pendingCount ? (
          <div className="bg-amber-50 border border-amber-300 rounded-lg p-4 mb-6 flex items-center justify-between">
            <span className="text-sm text-amber-800">⚠️ Ada <b>{pendingCount}</b> invoice City Ledger menunggu approval sebelum resmi jadi piutang.</span>
            <Link href="/ar/approval" className="text-sm font-semibold text-amber-900 underline">Review sekarang →</Link>
          </div>
        ) : null}

        <div className="bg-white rounded-lg border border-line p-5 mb-6 inline-block">
          <div className="text-xs text-slate">Total Piutang Belum Dibayar</div>
          <div className="text-2xl font-semibold text-brass">Rp {totalUnpaid.toLocaleString('id-ID')}</div>
        </div>

        <div className="grid grid-cols-3 gap-6">
          <div className="col-span-2 bg-white rounded-lg border border-line overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-mist text-xs uppercase text-slate">
                <tr>
                  <th className="text-left px-4 py-2">Perusahaan</th>
                  <th className="text-left px-4 py-2">Sumber</th>
                  <th className="text-right px-4 py-2">Jumlah</th>
                  <th className="text-left px-4 py-2">Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {invoices?.map((i: any) => (
                  <tr key={i.id} className="border-t border-line">
                    <td className="px-4 py-2">
                      <div>{i.ar_accounts?.company_name}</div>
                      <div className="text-xs text-slate">{i.invoice_no} · jth tempo {i.due_date}</div>
                    </td>
                    <td className="px-4 py-2 text-xs text-slate">{i.revenue_accounts?.name ?? 'Folio tamu'}</td>
                    <td className="px-4 py-2 text-right">Rp {Number(i.amount).toLocaleString('id-ID')}</td>
                    <td className="px-4 py-2">
                      <span className={`text-xs font-semibold px-2 py-1 rounded ${i.status === 'paid' ? 'bg-green-100 text-good' : 'bg-amber-100 text-amber-800'}`}>
                        {i.status === 'paid' ? `Lunas (${i.payment_method})` : 'Belum Bayar'}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-right">
                      <div className="flex gap-1 justify-end items-center">
                        {i.receipt_no && (
                          <Link href={`/ar/${i.id}/receipt`} className="text-xs font-semibold text-ink border border-line rounded px-2 py-1">🧾 Kuitansi</Link>
                        )}
                        {i.status === 'unpaid' && (
                          <form action={markArPaid.bind(null, i.id)} className="flex gap-1 justify-end">
                            <select name="payment_method" className="border border-line rounded px-1.5 py-1 text-xs">
                              <option value="cash">Cash</option>
                              <option value="bank_transfer">Transfer</option>
                            </select>
                            <button className="text-xs font-semibold text-good border border-good rounded px-2 py-1">Terima</button>
                          </form>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-6">
            <div className="bg-white rounded-lg border border-line p-5">
              <h2 className="font-semibold text-ink mb-3 text-sm">+ Tambah Perusahaan</h2>
              <form action={createArAccount} className="space-y-2">
                <input name="company_name" placeholder="Nama perusahaan" required className="w-full border border-line rounded px-2 py-1.5 text-sm" />
                <input name="contact" placeholder="Kontak" className="w-full border border-line rounded px-2 py-1.5 text-sm" />
                <input type="number" name="credit_limit" placeholder="Limit kredit (Rp)" className="w-full border border-line rounded px-2 py-1.5 text-sm" />
                <button className="bg-ink text-white text-xs px-3 py-1.5 rounded font-semibold">Simpan</button>
              </form>
            </div>

            <div className="bg-white rounded-lg border border-line p-5">
              <h2 className="font-semibold text-ink mb-3 text-sm">+ Tambah Invoice Manual</h2>
              <p className="text-[11px] text-slate mb-2">Untuk tagihan langsung ke perusahaan yang bukan dari checkout/F&B (mis. sewa venue event)</p>
              <form action={createArInvoice} className="space-y-2">
                <select name="ar_account_id" required className="w-full border border-line rounded px-2 py-1.5 text-sm">
                  <option value="">Pilih perusahaan…</option>
                  {accounts?.map((a: any) => <option key={a.id} value={a.id}>{a.company_name}</option>)}
                </select>
                <select name="revenue_account_id" required className="w-full border border-line rounded px-2 py-1.5 text-sm">
                  <option value="">Akun Revenue…</option>
                  {revenueAccounts?.map((r: any) => <option key={r.id} value={r.id}>{r.category} — {r.name}</option>)}
                </select>
                <input name="invoice_no" placeholder="No. Invoice" className="w-full border border-line rounded px-2 py-1.5 text-sm" />
                <input type="date" name="invoice_date" required defaultValue={new Date().toISOString().slice(0,10)} className="w-full border border-line rounded px-2 py-1.5 text-sm" />
                <input type="date" name="due_date" className="w-full border border-line rounded px-2 py-1.5 text-sm" />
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
