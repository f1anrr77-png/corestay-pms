import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import MobileShell from '@/components/MobileShell';

const STATUS: Record<string, { label: string; style: string }> = {
  booked: { label: 'Booked', style: 'bg-blue-100 text-blue-800' },
  checked_in: { label: 'Check-in', style: 'bg-green-100 text-good' },
  checked_out: { label: 'Check-out', style: 'bg-gray-100 text-slate' },
  cancelled: { label: 'Batal', style: 'bg-red-100 text-bad' },
  no_show: { label: 'No-show', style: 'bg-amber-100 text-amber-800' }
};

export default async function AktivitasPage() {
  const supabase = createClient();
  const { data } = await supabase
    .from('reservations')
    .select('id, status, check_in_date, check_out_date, created_at, guests(full_name), rooms(room_number)')
    .order('created_at', { ascending: false })
    .limit(20);
  const rows = (data ?? []) as any[];

  return (
    <MobileShell>
      <div className="px-5 pt-6">
        <h1 className="font-display text-2xl text-ink mb-1">Aktivitas</h1>
        <p className="text-xs text-slate mb-4">20 reservasi terbaru</p>
        <div className="space-y-3">
          {rows.map((r) => {
            const st = STATUS[r.status] ?? { label: r.status, style: 'bg-gray-100 text-slate' };
            return (
              <Link key={r.id} href="/reservations" className="block bg-white border border-line rounded-2xl px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-semibold text-ink text-sm truncate">{r.guests?.full_name ?? 'Tamu'}</div>
                  <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${st.style}`}>{st.label}</span>
                </div>
                <div className="text-xs text-slate mt-1">
                  Kamar {r.rooms?.room_number ?? '—'} · {r.check_in_date} → {r.check_out_date}
                </div>
                <div className="text-[11px] text-slate/70 mt-0.5">
                  Dibuat {r.created_at ? new Date(r.created_at).toLocaleString('id-ID') : '—'}
                </div>
              </Link>
            );
          })}
          {rows.length === 0 && <div className="text-center text-slate text-sm py-10">Belum ada aktivitas.</div>}
        </div>
      </div>
    </MobileShell>
  );
}
