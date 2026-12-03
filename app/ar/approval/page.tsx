import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import Link from 'next/link';
import { approveArInvoice, rejectArInvoice } from '../actions';

function rp(n: any) { return `Rp ${Math.round(Number(n ?? 0)).toLocaleString('id-ID')}`; }

export default async function ARApprovalControlPage() {
  const profile = await getProfile();
  const supabase = createClient();

  // Diurutkan berdasarkan tanggal AR masuk (invoice_date), yang paling lama
  // menunggu ditampilkan paling atas — sesuai permintaan kontrol approval.
  const { data: pending } = await supabase
    .from('ar_invoices')
    .select('*, ar_accounts(company_name, credit_limit), reservations(guests(full_name), rooms(room_number), check_out_date)')
    .eq('approval_status', 'pending')
    .order('invoice_date', { ascending: true });

  const { data: recentDecisions } = await supabase
    .from('ar_invoices')
    .select('*, ar_accounts(company_name), profiles!ar_invoices_approved_by_fkey(full_name)')
    .neq('approval_status', 'pending')
    .not('approved_at', 'is', null)
    .order('approved_at', { ascending: false })
    .limit(15);

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'finance'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-4xl">
        <div className="flex items-center justify-between mb-1">
          <h1 className="font-display text-2xl text-ink">✅ Kontrol Approve AR</h1>
          <Link href="/ar" className="text-sm text-slate">← Kembali ke Accounts Receivable</Link>
        </div>
        <p className="text-slate text-sm mb-6">
          Invoice City Ledger dari Check-out tamu wajib direview di sini sebelum resmi jadi piutang.
          Setelah di-approve, kuitansi penagihan otomatis diterbitkan.
        </p>

        <h2 className="font-semibold text-ink mb-3 text-sm">Menunggu Approval ({pending?.length ?? 0}) — diurutkan tanggal AR masuk</h2>
        {pending?.map((inv: any) => (
          <div key={inv.id} className="bg-white rounded-lg border-2 border-amber-300 p-5 mb-4">
            <div className="flex justify-between items-start mb-3">
              <div>
                <div className="font-semibold text-ink">{inv.ar_accounts?.company_name}</div>
                <div className="text-xs text-slate">
                  Tamu: {inv.reservations?.guests?.full_name ?? '—'} · Kamar {inv.reservations?.rooms?.room_number ?? '—'} · C/O {inv.reservations?.check_out_date ?? '—'}
                </div>
                <div className="text-xs text-slate">Tgl AR masuk: <b>{inv.invoice_date}</b> · No: {inv.invoice_no}</div>
              </div>
              <div className="text-right">
                <div className="font-display text-lg text-brass">{rp(inv.amount)}</div>
                <div className="text-xs text-slate">Limit kredit perusahaan: {rp(inv.ar_accounts?.credit_limit)}</div>
              </div>
            </div>
            <div className="flex gap-3 border-t border-line pt-3">
              <form action={approveArInvoice.bind(null, inv.id)}>
                <button className="text-sm font-semibold bg-good text-white rounded px-4 py-2">✅ Approve &amp; Terbitkan Kuitansi</button>
              </form>
              <details className="flex-1">
                <summary className="text-sm font-semibold text-bad cursor-pointer inline-block px-4 py-2 border border-bad rounded">❌ Tolak</summary>
                <form action={rejectArInvoice.bind(null, inv.id)} className="flex gap-2 mt-2">
                  <input name="reason" required placeholder="Alasan penolakan…" className="flex-1 border border-line rounded px-3 py-2 text-sm" />
                  <button className="text-sm font-semibold bg-bad text-white rounded px-4 py-2">Tolak</button>
                </form>
              </details>
            </div>
          </div>
        ))}
        {(!pending || pending.length === 0) && (
          <div className="bg-white rounded-lg border border-line p-8 text-center text-slate text-sm mb-8">
            Tidak ada invoice yang menunggu approval saat ini. 🎉
          </div>
        )}

        <h2 className="font-semibold text-ink mb-3 text-sm mt-8">Riwayat Keputusan Terbaru</h2>
        <div className="bg-white rounded-lg border border-line overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-mist text-slate text-xs uppercase">
              <tr>
                <th className="text-left px-4 py-2">Perusahaan</th>
                <th className="text-right px-4 py-2">Jumlah</th>
                <th className="text-left px-4 py-2">Keputusan</th>
                <th className="text-left px-4 py-2">Oleh</th>
                <th className="text-left px-4 py-2">Waktu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {recentDecisions?.map((d: any) => (
                <tr key={d.id}>
                  <td className="px-4 py-2">{d.ar_accounts?.company_name}</td>
                  <td className="px-4 py-2 text-right">{rp(d.amount)}</td>
                  <td className="px-4 py-2">
                    <span className={`text-xs font-semibold px-2 py-1 rounded ${d.approval_status === 'approved' ? 'bg-green-100 text-good' : 'bg-red-100 text-bad'}`}>
                      {d.approval_status === 'approved' ? 'Approved' : `Ditolak: ${d.rejection_reason ?? ''}`}
                    </span>
                  </td>
                  <td className="px-4 py-2">{d.profiles?.full_name}</td>
                  <td className="px-4 py-2 text-xs">{new Date(d.approved_at).toLocaleString('id-ID')}</td>
                </tr>
              ))}
              {(!recentDecisions || recentDecisions.length === 0) && (
                <tr><td colSpan={5} className="px-4 py-6 text-center text-slate text-xs">Belum ada riwayat keputusan.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
