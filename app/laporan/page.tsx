import { getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import Link from 'next/link';

export default async function LaporanHubPage() {
  const profile = await getProfile();

  const reports = [
    { title: 'FO Cash Report', icon: '🧾', desc: 'Ringkasan transaksi & rekonsiliasi kas per shift kasir', href: '/reports/shift-closing' },
    { title: 'Night Audit Report', icon: '🌙', desc: 'Guest in-house, statistik harian, FO cash, revenue vs budget', href: '/reports/night-audit' },
    { title: 'Laporan Bulanan', icon: '📅', desc: 'Ringkasan revenue, AP, AR, dan kas sebulan penuh', href: '/reports/monthly' },
    { title: 'Laba Rugi', icon: '📈', desc: 'Pendapatan dikurangi beban untuk periode tertentu', href: '/gl/laba-rugi' },
    { title: 'Neraca', icon: '⚖️', desc: 'Aset, liabilitas, dan ekuitas per tanggal tertentu', href: '/gl/neraca' },
    { title: 'Room Availability', icon: '🗓️', desc: 'Cek kamar kosong untuk rentang tanggal tertentu', href: '/reports/availability' },
    { title: 'Expected Arrival / Departure', icon: '📆', desc: 'Perkiraan kedatangan & keberangkatan ke depan', href: '/reports/expected' },
    { title: 'Guest Bill Correction Report', icon: '📝', desc: 'Riwayat koreksi & pembatalan transaksi tamu (audit)', href: '/reports/corrections' }
  ];

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'admin'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-2xl">
        <h1 className="font-display text-2xl text-ink mb-1">📊 Laporan</h1>
        <p className="text-slate text-sm mb-6">Semua laporan operasional & keuangan dalam satu tempat</p>

        <div className="space-y-3">
          {reports.map((r) => (
            <Link
              key={r.title}
              href={r.href}
              className="flex items-center gap-4 bg-white rounded-lg border border-line p-4 hover:shadow-md transition"
            >
              <span className="text-2xl">{r.icon}</span>
              <div>
                <div className="font-semibold text-ink text-sm">{r.title}</div>
                <div className="text-xs text-slate">{r.desc}</div>
              </div>
            </Link>
          ))}
        </div>
      </main>
    </div>
  );
}
