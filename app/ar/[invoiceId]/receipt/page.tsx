import { createClient } from '@/lib/supabase/server';
import Image from 'next/image';
import Link from 'next/link';
import PrintButton from '@/components/PrintButton';
import { notFound } from 'next/navigation';

function rp(n: any) { return `Rp ${Math.round(Number(n ?? 0)).toLocaleString('id-ID')}`; }

function terbilang(n: number): string {
  const satuan = ['', 'Satu', 'Dua', 'Tiga', 'Empat', 'Lima', 'Enam', 'Tujuh', 'Delapan', 'Sembilan', 'Sepuluh',
    'Sebelas'];
  if (n < 12) return satuan[n];
  if (n < 20) return terbilang(n - 10) + ' Belas';
  if (n < 100) return terbilang(Math.floor(n / 10)) + ' Puluh ' + terbilang(n % 10);
  if (n < 200) return 'Seratus ' + terbilang(n - 100);
  if (n < 1000) return terbilang(Math.floor(n / 100)) + ' Ratus ' + terbilang(n % 100);
  if (n < 2000) return 'Seribu ' + terbilang(n - 1000);
  if (n < 1000000) return terbilang(Math.floor(n / 1000)) + ' Ribu ' + terbilang(n % 1000);
  if (n < 1000000000) return terbilang(Math.floor(n / 1000000)) + ' Juta ' + terbilang(n % 1000000);
  return terbilang(Math.floor(n / 1000000000)) + ' Milyar ' + terbilang(n % 1000000000);
}

export default async function ARReceiptPage({ params }: { params: { invoiceId: string } }) {
  const supabase = createClient();

  const { data: invoice } = await supabase
    .from('ar_invoices')
    .select('*, ar_accounts(company_name, contact), reservations(guests(full_name), rooms(room_number), check_in_date, check_out_date), profiles!ar_invoices_approved_by_fkey(full_name)')
    .eq('id', params.invoiceId)
    .single();

  if (!invoice) notFound();
  // Kuitansi hanya berlaku untuk invoice yang sudah di-approve (punya receipt_no)
  if (!invoice.receipt_no) notFound();

  return (
    <div className="min-h-screen bg-mist print:bg-white">
      <style>{`@media print { .no-print { display: none !important; } body { -webkit-print-color-adjust: exact; } }`}</style>
      <div className="no-print sticky top-0 bg-white border-b border-line px-6 py-3 flex justify-between items-center shadow-sm z-10">
        <Link href="/ar" className="text-sm text-slate">← Kembali</Link>
        <PrintButton />
      </div>

      <div className="max-w-2xl mx-auto bg-white my-8 p-10 shadow-lg print:shadow-none print:my-0">
        <div className="flex items-center justify-between mb-8 pb-6 border-b-2 border-ink">
          <div className="flex items-center gap-3">
            <Image src="/logo.png" alt="Corestay" width={40} height={40} />
            <div className="font-display text-lg text-ink font-bold">Corestay Hotel</div>
          </div>
          <div className="text-right">
            <div className="font-display text-xl text-ink">KUITANSI PENAGIHAN</div>
            <div className="text-xs text-slate">No: {invoice.receipt_no}</div>
          </div>
        </div>

        <div className="mb-6">
          <div className="text-xs text-slate mb-1">Sudah terima dari:</div>
          <div className="font-semibold text-ink text-lg">{invoice.ar_accounts?.company_name}</div>
          {invoice.ar_accounts?.contact && <div className="text-sm text-slate">{invoice.ar_accounts.contact}</div>}
        </div>

        <div className="mb-6 bg-mist rounded-lg p-4">
          <div className="text-xs text-slate mb-1">Untuk pembayaran:</div>
          <div className="text-sm text-ink">
            Tagihan City Ledger — {invoice.reservations?.guests?.full_name ?? 'Tamu'}, Kamar {invoice.reservations?.rooms?.room_number ?? '—'}
            {invoice.reservations?.check_in_date && (
              <> ({invoice.reservations.check_in_date} s/d {invoice.reservations.check_out_date})</>
            )}
          </div>
          {invoice.notes && <div className="text-xs text-slate mt-1">{invoice.notes}</div>}
        </div>

        <div className="mb-6 border-t border-b border-line py-4">
          <div className="text-xs text-slate mb-1">Jumlah:</div>
          <div className="font-display text-2xl text-ink mb-1">{rp(invoice.amount)}</div>
          <div className="text-xs text-slate italic">
            Terbilang: {terbilang(Math.round(Number(invoice.amount))).trim().replace(/\s+/g, ' ')} Rupiah
          </div>
        </div>

        <div className="grid grid-cols-2 gap-6 text-sm mb-8">
          <div>
            <div className="text-xs text-slate">No. Invoice AR</div>
            <div className="font-medium">{invoice.invoice_no}</div>
          </div>
          <div>
            <div className="text-xs text-slate">Tanggal Invoice</div>
            <div className="font-medium">{invoice.invoice_date}</div>
          </div>
          <div>
            <div className="text-xs text-slate">Jatuh Tempo</div>
            <div className="font-medium">{invoice.due_date ?? '—'}</div>
          </div>
          <div>
            <div className="text-xs text-slate">Disetujui oleh</div>
            <div className="font-medium">{invoice.profiles?.full_name ?? '—'}</div>
          </div>
        </div>

        <div className="flex justify-end">
          <div className="text-center">
            <div className="text-sm text-slate mb-16">Hormat kami,</div>
            <div className="border-t border-ink pt-1 text-sm font-medium">Finance / Accounting</div>
          </div>
        </div>

        <p className="text-[10px] text-slate text-center mt-8">
          Kuitansi ini diterbitkan otomatis oleh sistem setelah invoice disetujui — {invoice.approved_at ? new Date(invoice.approved_at).toLocaleString('id-ID') : ''}
        </p>
      </div>
    </div>
  );
}
