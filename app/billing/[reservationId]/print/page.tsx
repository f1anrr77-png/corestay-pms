import { createClient } from '@/lib/supabase/server';
import Image from 'next/image';
import Link from 'next/link';
import PrintButton from '@/components/PrintButton';

export default async function PrintBillPage({ params }: { params: { reservationId: string } }) {
  const supabase = createClient();
  const reservationId = params.reservationId;

  const { data: reservation } = await supabase
    .from('reservations')
    .select('*, guests(full_name, phone, address, id_type, id_number, nationality), rooms(room_number, room_types(name))')
    .eq('id', reservationId)
    .single();

  const { data: items } = await supabase
    .from('folio_items')
    .select('*, revenue_accounts(name, department)')
    .eq('reservation_id', reservationId)
    .order('transaction_date');

  const { data: payments } = await supabase
    .from('payments')
    .select('*')
    .eq('reservation_id', reservationId)
    .order('created_at');

  const totalGross = items?.reduce((s, i) => s + Number(i.amount), 0) ?? 0;
  const totalService = items?.reduce((s, i) => s + Number(i.service_amount), 0) ?? 0;
  const totalTax = items?.reduce((s, i) => s + Number(i.tax_amount), 0) ?? 0;
  const grandTotal = totalGross + totalService + totalTax;
  const totalPaid = payments?.reduce((s, p) => s + Number(p.amount), 0) ?? 0;
  const balanceDue = grandTotal - totalPaid;

  const methodLabel: Record<string, string> = {
    cash: 'Cash', card: 'Kartu', bank_transfer: 'Transfer Bank', city_ledger: 'City Ledger', ewallet: 'E-Wallet', qris: 'QRIS'
  };

  const isFinal = reservation?.status === 'checked_out';
  const now = new Date();

  return (
    <div className="min-h-screen bg-mist print:bg-white">
      <style>{`
        @media print {
          .no-print { display: none !important; }
          body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>

      <div className="no-print sticky top-0 bg-white border-b border-line px-6 py-3 flex justify-between items-center shadow-sm z-10">
        <Link href={`/billing/${reservationId}`} className="text-sm text-slate">← Kembali ke Folio</Link>
        <PrintButton />
      </div>

      <div className="max-w-2xl mx-auto bg-white my-8 p-10 shadow-lg print:shadow-none print:my-0">
        <div className="flex items-center justify-between mb-8 pb-6 border-b-2 border-ink">
          <div className="flex items-center gap-3">
            <Image src="/logo.png" alt="Corestay" width={44} height={44} />
            <div>
              <div className="font-display text-lg text-ink font-bold">Corestay Hotel</div>
              <div className="text-[11px] text-slate">Powered by Corestay PMS</div>
            </div>
          </div>
          <div className="text-right">
            <div className="font-display text-xl text-ink">{isFinal ? 'FINAL BILL' : 'STATEMENT OF ACCOUNT'}</div>
            <div className="text-xs text-slate">No: {reservation?.register_no ?? reservationId.slice(0, 8).toUpperCase()}</div>
            <div className="text-xs text-slate">Dicetak: {now.toLocaleString('id-ID')}</div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-6 mb-6 text-sm">
          <div>
            <div className="text-xs font-semibold text-slate uppercase mb-1">Tamu</div>
            <div className="font-semibold text-ink">{reservation?.guests?.full_name}</div>
            <div className="text-slate">{reservation?.guests?.phone}</div>
            {reservation?.guests?.address && <div className="text-slate">{reservation.guests.address}</div>}
            {reservation?.guests?.id_type && (
              <div className="text-slate">{reservation.guests.id_type}: {reservation.guests.id_number} · {reservation.guests.nationality}</div>
            )}
          </div>
          <div>
            <div className="text-xs font-semibold text-slate uppercase mb-1">Detail Menginap</div>
            <div>Kamar: <strong>{reservation?.rooms?.room_number}</strong> — {reservation?.rooms?.room_types?.name}</div>
            <div>Check-in: {reservation?.check_in_date}</div>
            <div>Check-out: {reservation?.check_out_date}</div>
          </div>
        </div>

        <table className="w-full text-sm mb-6">
          <thead>
            <tr className="border-b-2 border-ink text-xs uppercase text-slate">
              <th className="text-left py-2">Tanggal</th>
              <th className="text-left py-2">Deskripsi</th>
              <th className="text-right py-2">Jumlah</th>
            </tr>
          </thead>
          <tbody>
            {items?.map((i: any) => (
              <tr key={i.id} className="border-b border-line">
                <td className="py-1.5">{i.transaction_date}</td>
                <td className="py-1.5">{i.revenue_accounts?.name}{i.description ? ` — ${i.description}` : ''}</td>
                <td className="py-1.5 text-right">Rp {Number(i.amount + i.service_amount + i.tax_amount).toLocaleString('id-ID')}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-line">
              <td colSpan={2} className="py-1.5">Subtotal</td>
              <td className="py-1.5 text-right">Rp {totalGross.toLocaleString('id-ID')}</td>
            </tr>
            <tr>
              <td colSpan={2} className="py-1.5">Service Charge</td>
              <td className="py-1.5 text-right">Rp {totalService.toLocaleString('id-ID')}</td>
            </tr>
            <tr>
              <td colSpan={2} className="py-1.5">Tax</td>
              <td className="py-1.5 text-right">Rp {totalTax.toLocaleString('id-ID')}</td>
            </tr>
            <tr className="font-bold border-t-2 border-ink">
              <td colSpan={2} className="py-2">Grand Total</td>
              <td className="py-2 text-right">Rp {grandTotal.toLocaleString('id-ID')}</td>
            </tr>
          </tfoot>
        </table>

        {payments && payments.length > 0 && (
          <div className="mb-6">
            <div className="text-xs font-semibold text-slate uppercase mb-2">Pembayaran</div>
            <table className="w-full text-sm">
              <tbody>
                {payments.map((p: any) => (
                  <tr key={p.id} className="border-b border-line">
                    <td className="py-1.5">{new Date(p.created_at).toLocaleDateString('id-ID')} — {methodLabel[p.method] ?? p.method}</td>
                    <td className="py-1.5 text-right">Rp {Number(p.amount).toLocaleString('id-ID')}</td>
                  </tr>
                ))}
                <tr className="font-semibold">
                  <td className="py-1.5">Total Dibayar</td>
                  <td className="py-1.5 text-right">Rp {totalPaid.toLocaleString('id-ID')}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}

        <div className={`text-right font-bold text-lg mb-8 ${balanceDue > 0 ? 'text-bad' : 'text-good'}`}>
          {balanceDue > 0 ? `Sisa Tagihan: Rp ${balanceDue.toLocaleString('id-ID')}` : 'LUNAS ✓'}
        </div>

        <div className="grid grid-cols-2 gap-8 mt-16 text-sm text-center">
          <div>
            <div className="border-t border-ink pt-2">Tanda Tangan Tamu</div>
          </div>
          <div>
            <div className="border-t border-ink pt-2">Front Office Cashier</div>
          </div>
        </div>

        <p className="text-center text-[11px] text-slate mt-10">Terima kasih telah menginap bersama kami.</p>
      </div>
    </div>
  );
}
