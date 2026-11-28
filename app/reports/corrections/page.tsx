import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import Link from 'next/link';

export default async function GuestBillCorrectionReportPage() {
  const profile = await getProfile();
  const supabase = createClient();

  const { data: corrections } = await supabase
    .from('folio_items')
    .select('*, revenue_accounts(name), reservations(rooms(room_number), guests(full_name))')
    .or('description.ilike.%[Dikoreksi%,description.ilike.%[DIBATALKAN%')
    .order('created_at', { ascending: false })
    .limit(100);

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'finance'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-3xl">
        <h1 className="font-display text-2xl text-ink mb-1">📝 Guest Bill Correction Report</h1>
        <p className="text-slate text-sm mb-6">Riwayat semua koreksi & pembatalan transaksi tamu — untuk audit</p>

        <div className="bg-white rounded-lg border border-line overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-mist text-xs uppercase text-slate">
              <tr>
                <th className="text-left px-4 py-2">Tanggal</th>
                <th className="text-left px-4 py-2">Kamar / Tamu</th>
                <th className="text-left px-4 py-2">Keterangan</th>
                <th className="text-right px-4 py-2">Jumlah Saat Ini</th>
              </tr>
            </thead>
            <tbody>
              {corrections?.map((c: any) => (
                <tr key={c.id} className="border-t border-line">
                  <td className="px-4 py-2">{c.transaction_date}</td>
                  <td className="px-4 py-2">
                    {c.reservations ? (
                      <Link href={`/billing/${c.reservation_id}`} className="text-ink underline">
                        {c.reservations.rooms?.room_number} — {c.reservations.guests?.full_name}
                      </Link>
                    ) : '—'}
                  </td>
                  <td className="px-4 py-2 text-xs">
                    <span className={c.description?.includes('DIBATALKAN') ? 'text-bad font-semibold' : 'text-brass font-semibold'}>
                      {c.description}
                    </span>
                  </td>
                  <td className="px-4 py-2 text-right">Rp {Number(c.amount).toLocaleString('id-ID')}</td>
                </tr>
              ))}
              {(!corrections || corrections.length === 0) && (
                <tr><td colSpan={4} className="px-4 py-8 text-center text-slate text-sm">Belum ada koreksi/pembatalan tercatat.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
