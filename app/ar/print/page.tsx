import { createClient } from '@/lib/supabase/server';
import Image from 'next/image';
import Link from 'next/link';
import PrintButton from '@/components/PrintButton';

export default async function ARPrintPage() {
  const supabase = createClient();
  const { data: invoices } = await supabase
    .from('ar_invoices')
    .select('*, ar_accounts(company_name), revenue_accounts(name)')
    .order('invoice_date', { ascending: false });

  const totalAll = invoices?.reduce((s, i) => s + Number(i.amount), 0) ?? 0;
  const totalUnpaid = invoices?.filter((i: any) => i.status === 'unpaid').reduce((s, i) => s + Number(i.amount), 0) ?? 0;

  return (
    <div className="min-h-screen bg-mist print:bg-white">
      <style>{`@media print { .no-print { display: none !important; } body { -webkit-print-color-adjust: exact; } }`}</style>
      <div className="no-print sticky top-0 bg-white border-b border-line px-6 py-3 flex justify-between items-center shadow-sm z-10">
        <Link href="/ar" className="text-sm text-slate">← Kembali</Link>
        <PrintButton />
      </div>

      <div className="max-w-3xl mx-auto bg-white my-8 p-10 shadow-lg print:shadow-none print:my-0">
        <div className="flex items-center justify-between mb-8 pb-6 border-b-2 border-ink">
          <div className="flex items-center gap-3">
            <Image src="/logo.png" alt="Corestay" width={40} height={40} />
            <div className="font-display text-lg text-ink font-bold">Corestay Hotel</div>
          </div>
          <div className="text-right">
            <div className="font-display text-xl text-ink">ACCOUNTS RECEIVABLE LISTING</div>
            <div className="text-xs text-slate">Dicetak: {new Date().toLocaleString('id-ID')}</div>
          </div>
        </div>

        <table className="w-full text-sm mb-6">
          <thead>
            <tr className="border-b-2 border-ink text-xs uppercase text-slate">
              <th className="text-left py-2">Tanggal</th>
              <th className="text-left py-2">Perusahaan</th>
              <th className="text-left py-2">Sumber</th>
              <th className="text-right py-2">Jumlah</th>
              <th className="text-left py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {invoices?.map((i: any) => (
              <tr key={i.id} className="border-b border-line">
                <td className="py-1.5">{i.invoice_date}</td>
                <td className="py-1.5">{i.ar_accounts?.company_name}</td>
                <td className="py-1.5">{i.revenue_accounts?.name ?? 'Folio tamu'}</td>
                <td className="py-1.5 text-right">Rp {Number(i.amount).toLocaleString('id-ID')}</td>
                <td className="py-1.5">{i.status === 'paid' ? `Lunas (${i.payment_method})` : 'Belum Bayar'}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-semibold border-t border-line">
              <td colSpan={3} className="py-2">Total Belum Tertagih</td>
              <td className="py-2 text-right text-brass">Rp {totalUnpaid.toLocaleString('id-ID')}</td>
              <td></td>
            </tr>
            <tr className="font-bold border-t-2 border-ink">
              <td colSpan={3} className="py-2">Total Keseluruhan</td>
              <td className="py-2 text-right">Rp {totalAll.toLocaleString('id-ID')}</td>
              <td></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
