import { createClient } from '@/lib/supabase/server';
import Image from 'next/image';
import Link from 'next/link';
import PrintButton from '@/components/PrintButton';

export default async function GeneralCashierPrintPage() {
  const supabase = createClient();
  const { data: handovers } = await supabase
    .from('general_cashier_log')
    .select('*, shifts(shift_name), profiles(full_name)')
    .order('created_at', { ascending: false });

  const totalAll = handovers?.reduce((s, h) => s + Number(h.amount_received), 0) ?? 0;

  return (
    <div className="min-h-screen bg-mist print:bg-white">
      <style>{`@media print { .no-print { display: none !important; } body { -webkit-print-color-adjust: exact; } }`}</style>
      <div className="no-print sticky top-0 bg-white border-b border-line px-6 py-3 flex justify-between items-center shadow-sm z-10">
        <Link href="/general-cashier" className="text-sm text-slate">← Kembali</Link>
        <PrintButton />
      </div>

      <div className="max-w-3xl mx-auto bg-white my-8 p-10 shadow-lg print:shadow-none print:my-0">
        <div className="flex items-center justify-between mb-8 pb-6 border-b-2 border-ink">
          <div className="flex items-center gap-3">
            <Image src="/logo.png" alt="Corestay" width={40} height={40} />
            <div className="font-display text-lg text-ink font-bold">Corestay Hotel</div>
          </div>
          <div className="text-right">
            <div className="font-display text-xl text-ink">GENERAL CASHIER — RIWAYAT SETORAN</div>
            <div className="text-xs text-slate">Dicetak: {new Date().toLocaleString('id-ID')}</div>
          </div>
        </div>

        <table className="w-full text-sm mb-6">
          <thead>
            <tr className="border-b-2 border-ink text-xs uppercase text-slate">
              <th className="text-left py-2">Tanggal</th>
              <th className="text-left py-2">Shift</th>
              <th className="text-left py-2">Diterima Oleh</th>
              <th className="text-right py-2">Jumlah</th>
            </tr>
          </thead>
          <tbody>
            {handovers?.map((h: any) => (
              <tr key={h.id} className="border-b border-line">
                <td className="py-1.5">{new Date(h.created_at).toLocaleString('id-ID')}</td>
                <td className="py-1.5">{h.shifts?.shift_name}</td>
                <td className="py-1.5">{h.profiles?.full_name}</td>
                <td className="py-1.5 text-right">Rp {Number(h.amount_received).toLocaleString('id-ID')}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-bold border-t-2 border-ink">
              <td colSpan={3} className="py-2">Total Kas di Brankas Utama</td>
              <td className="py-2 text-right">Rp {totalAll.toLocaleString('id-ID')}</td>
            </tr>
          </tfoot>
        </table>

        <div className="grid grid-cols-2 gap-8 mt-16 text-sm text-center">
          <div><div className="border-t border-ink pt-2">General Cashier</div></div>
          <div><div className="border-t border-ink pt-2">Finance Manager</div></div>
        </div>
      </div>
    </div>
  );
}
