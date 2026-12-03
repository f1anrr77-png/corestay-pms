import Link from 'next/link';
import { createClient, getProfile } from '@/lib/supabase/server';
import MobileShell from '@/components/MobileShell';
import HomeCarousel, { type Slide } from '@/components/HomeCarousel';
import { servicesForRole } from '@/lib/services';
import { ROLE_LABEL, isFullAccess } from '@/lib/access';

export default async function BerandaPage({ searchParams }: { searchParams: { akses?: string } }) {
  const profile = await getProfile();
  const supabase = createClient();
  const role = profile?.role ?? 'front_office';
  const property = (profile as any)?.properties ?? null;

  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const dateLabel = now.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  const [
    { count: totalRooms }, { count: occupied }, { count: dirty },
    { count: arrivals }, { count: departures }, { count: pendingOta }
  ] = await Promise.all([
    supabase.from('rooms').select('*', { count: 'exact', head: true }),
    supabase.from('rooms').select('*', { count: 'exact', head: true }).eq('status', 'occupied'),
    supabase.from('rooms').select('*', { count: 'exact', head: true }).eq('status', 'vacant_dirty'),
    supabase.from('reservations').select('*', { count: 'exact', head: true }).eq('check_in_date', today).eq('status', 'booked'),
    supabase.from('reservations').select('*', { count: 'exact', head: true }).eq('check_out_date', today).eq('status', 'checked_in'),
    supabase.from('ota_bookings').select('*', { count: 'exact', head: true }).eq('status', 'pending')
  ]);

  const full = isFullAccess(role);
  const mine = servicesForRole(role);
  let revenueToday = 0, cashToday = 0, arOutstanding = 0;
  if (full) {
    const [{ data: fi }, { data: pay }, { data: ar }] = await Promise.all([
      supabase.from('folio_items').select('amount, service_amount, tax_amount').eq('transaction_date', today),
      supabase.from('payments').select('amount').eq('transaction_date', today),
      supabase.from('ar_invoices').select('amount').neq('status', 'paid')
    ]);
    revenueToday = (fi ?? []).reduce((s: number, r: any) => s + Number(r.amount) + Number(r.service_amount) + Number(r.tax_amount), 0);
    cashToday = (pay ?? []).reduce((s: number, r: any) => s + Number(r.amount), 0);
    arOutstanding = (ar ?? []).reduce((s: number, r: any) => s + Number(r.amount), 0);
  }
  const rp = (n: number) => `Rp ${Math.round(n).toLocaleString('id-ID')}`;
  const groups = Array.from(new Set(mine.map((x) => x.group)));

  const total = totalRooms ?? 0;
  const occPct = total > 0 ? Math.round(((occupied ?? 0) / total) * 100) : 0;

  const slides: Slide[] = [
    { title: 'Okupansi Hari Ini', value: `${occPct}%`, sub: `${occupied ?? 0} dari ${total} kamar terisi`, href: '/room-status', gradient: 'bg-gradient-to-br from-ink via-slate to-[#0b3a66]' },
    { title: 'Kedatangan Hari Ini', value: String(arrivals ?? 0), sub: 'Tamu menunggu check-in', href: '/front-desk', gradient: 'bg-gradient-to-br from-[#0b3a66] to-[#1d6fb8]' },
    { title: 'Keberangkatan Hari Ini', value: String(departures ?? 0), sub: 'Tamu menunggu check-out', href: '/front-desk', gradient: 'bg-gradient-to-br from-[#7a1f1a] to-bad' },
    { title: 'Kamar Perlu Dibersihkan', value: String(dirty ?? 0), sub: 'Status vacant dirty', href: '/housekeeping', gradient: 'bg-gradient-to-br from-[#1f5f46] to-good' }
  ];

  const quick = mine.filter((s) => s.href !== '/dashboard').slice(0, 7);

  return (
    <MobileShell>
      {/* sapaan */}
      <div className="px-5 pt-5 pb-3 flex items-center gap-3">
        {property?.logo_url ? (
          <img src={property.logo_url} alt="" className="w-10 h-10 rounded-lg object-cover" />
        ) : (
          <div className="w-10 h-10 rounded-lg bg-ink text-white flex items-center justify-center">🏨</div>
        )}
        <div className="min-w-0">
          <div className="text-sm font-semibold text-ink truncate">{property?.name ?? 'Hotel PMS'}</div>
          <div className="text-xs text-slate truncate">{ROLE_LABEL[role] ?? role} · {profile?.full_name ?? 'Tamu'} · {dateLabel}</div>
        </div>
      </div>

      <div className="px-5">
        {searchParams?.akses === 'ditolak' && (
          <div className="mb-4 rounded-2xl bg-red-50 border border-red-200 text-bad text-sm px-4 py-3">
            Halaman tersebut tidak termasuk hak akses departemen Anda.
          </div>
        )}
        <HomeCarousel slides={slides} />

        {/* kartu sorotan */}
        <Link
          href="/channel-manager/bookings"
          className="mt-5 flex items-center justify-between rounded-3xl px-5 py-5 text-white bg-gradient-to-r from-[#2c6fb5] to-[#7fb5e6]"
        >
          <div>
            <div className="font-display text-xl font-bold">BOOKING OTA</div>
            <div className="text-sm opacity-95">{pendingOta ?? 0} menunggu approval</div>
            <div className="text-xs opacity-90 mt-0.5">Kelola Channel Manager</div>
          </div>
          <span className="text-3xl opacity-90">›</span>
        </Link>

        {full ? (
          <>
            {/* ringkasan eksekutif (Owner / GM / Admin) */}
            <h2 className="font-display text-2xl text-ink mt-7 mb-3">Ringkasan Eksekutif</h2>
            <div className="grid grid-cols-2 gap-3">
              {[
                ['Revenue Hari Ini', rp(revenueToday)],
                ['Kas Diterima Hari Ini', rp(cashToday)],
                ['Piutang AR Outstanding', rp(arOutstanding)],
                ['Okupansi', `${occPct}% (${occupied ?? 0}/${total})`]
              ].map(([k, v]) => (
                <div key={k} className="bg-white border border-line rounded-2xl px-4 py-3">
                  <div className="text-[11px] text-slate uppercase font-semibold">{k}</div>
                  <div className="font-display text-lg text-ink mt-1">{v}</div>
                </div>
              ))}
            </div>

            {/* seluruh menu per departemen */}
            <h2 className="font-display text-2xl text-ink mt-7 mb-1">Semua Menu</h2>
            <p className="text-xs text-slate mb-4">Full akses — seluruh departemen.</p>
            {groups.map((g) => (
              <section key={g} className="mb-6">
                <h3 className="text-xs font-semibold tracking-widest uppercase text-slate mb-3">{g}</h3>
                <div className="grid grid-cols-4 gap-x-2 gap-y-5">
                  {mine.filter((x) => x.group === g).map((x) => (
                    <Link key={x.href} href={x.href} className="flex flex-col items-center text-center">
                      <span className={`w-[68px] h-[68px] rounded-2xl ${x.tint} flex items-center justify-center text-3xl`}>{x.icon}</span>
                      <span className="text-[13px] leading-tight text-ink mt-2">{x.label}</span>
                    </Link>
                  ))}
                </div>
              </section>
            ))}
          </>
        ) : (
          <>
            {/* akses cepat sesuai departemen */}
            <h2 className="font-display text-2xl text-ink mt-7 mb-1">Akses Cepat Layanan</h2>
            <p className="text-xs text-slate mb-4">Menu {ROLE_LABEL[role] ?? role}</p>
            <div className="grid grid-cols-4 gap-x-2 gap-y-5">
              {quick.map((x) => (
                <Link key={x.href} href={x.href} className="flex flex-col items-center text-center">
                  <span className={`w-[68px] h-[68px] rounded-2xl ${x.tint} flex items-center justify-center text-3xl`}>{x.icon}</span>
                  <span className="text-[13px] leading-tight text-ink mt-2">{x.label}</span>
                </Link>
              ))}
              <Link href="/layanan" className="flex flex-col items-center text-center">
                <span className="w-[68px] h-[68px] rounded-2xl bg-gray-100 flex items-center justify-center">
                  <span className="grid grid-cols-2 gap-1">
                    <i className="w-3.5 h-3.5 rounded bg-bad block" /><i className="w-3.5 h-3.5 rounded-full bg-bad block" />
                    <i className="w-3.5 h-3.5 rounded-full bg-bad block" /><i className="w-3.5 h-3.5 rounded bg-bad block" />
                  </span>
                </span>
                <span className="text-[13px] leading-tight text-ink mt-2">Semua</span>
              </Link>
            </div>
          </>
        )}
      </div>
    </MobileShell>
  );
}
