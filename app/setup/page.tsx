import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import Link from 'next/link';

export default async function SetupPage() {
  const profile = await getProfile();
  const supabase = createClient();

  const { count: roomCount } = await supabase.from('rooms').select('*', { count: 'exact', head: true });
  const { count: roomTypeCount } = await supabase.from('room_types').select('*', { count: 'exact', head: true });
  const { count: menuCount } = await supabase.from('fnb_menu_items').select('*', { count: 'exact', head: true });
  const { count: glCount } = await supabase.from('gl_accounts').select('*', { count: 'exact', head: true });
  const { count: vendorCount } = await supabase.from('vendors').select('*', { count: 'exact', head: true });
  const { count: arCount } = await supabase.from('ar_accounts').select('*', { count: 'exact', head: true });
  const { count: budgetCount } = await supabase.from('budgets').select('*', { count: 'exact', head: true });
  const { count: channelCount } = await supabase.from('ota_channels').select('*', { count: 'exact', head: true });
  const { count: openShiftCount } = await supabase.from('shifts').select('*', { count: 'exact', head: true }).eq('status', 'open');

  const sections = [
    {
      title: 'Master Kamar',
      icon: '🛏️',
      desc: 'Tipe kamar & daftar kamar hotel',
      href: '/rooms',
      status: `${roomTypeCount ?? 0} tipe · ${roomCount ?? 0} kamar`,
      done: (roomCount ?? 0) > 0
    },
    {
      title: 'F&B Menu Master',
      icon: '🍽️',
      desc: 'Menu Restaurant, Room Service, Bar/Lounge',
      href: '/fnb/menu',
      status: `${menuCount ?? 0} item menu`,
      done: (menuCount ?? 0) > 0
    },
    {
      title: 'Chart of Accounts (Kode Perkiraan)',
      icon: '📊',
      desc: 'Kode akun standar hotel & accounting — bisa tambah/edit/hapus',
      href: '/gl',
      status: `${glCount ?? 0} akun`,
      done: (glCount ?? 0) > 0
    },
    {
      title: 'Saldo Awal (Opening Balance)',
      icon: '🏦',
      desc: 'Input saldo awal Kas, Bank, Modal saat mulai pakai sistem — lewat Jurnal Manual di GL',
      href: '/gl',
      status: 'Posting via menu Jurnal Baru di GL',
      done: null
    },
    {
      title: 'Data Vendor (untuk AP)',
      icon: '📤',
      desc: 'Supplier / vendor untuk tagihan Accounts Payable',
      href: '/ap',
      status: `${vendorCount ?? 0} vendor`,
      done: (vendorCount ?? 0) > 0
    },
    {
      title: 'Data Perusahaan / City Ledger (untuk AR)',
      icon: '📥',
      desc: 'Perusahaan langganan untuk piutang Accounts Receivable',
      href: '/ar',
      status: `${arCount ?? 0} perusahaan`,
      done: (arCount ?? 0) > 0
    },
    {
      title: 'Budget Bulanan',
      icon: '🎯',
      desc: 'Target budget untuk laporan Night Audit & Laporan Bulanan',
      href: '/budget',
      status: `${budgetCount ?? 0} baris budget diisi`,
      done: (budgetCount ?? 0) > 0
    },
    {
      title: 'Shift Kasir',
      icon: '🕒',
      desc: 'Buka/tutup shift kasir harian',
      href: '/shifts',
      status: openShiftCount ? `${openShiftCount} shift sedang berjalan` : 'Tidak ada shift aktif',
      done: null
    },
    {
      title: 'Channel Manager OTA',
      icon: '🌐',
      desc: 'Hubungkan Booking.com/Agoda/Traveloka dll',
      href: '/channel-manager',
      status: `${channelCount ?? 0} channel`,
      done: (channelCount ?? 0) > 0
    }
  ];

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'admin'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-3xl">
        <h1 className="font-display text-2xl text-ink mb-1">⚙️ Setup Awal</h1>
        <p className="text-slate text-sm mb-6">
          Pusat semua master data & pengaturan dasar — isi ini dulu sebelum operasional harian dimulai
        </p>

        <div className="space-y-3">
          {sections.map((s) => (
            <Link
              key={s.title}
              href={s.href}
              className="flex items-center gap-4 bg-white rounded-lg border border-line p-4 hover:shadow-md transition"
            >
              <span className="text-2xl">{s.icon}</span>
              <div className="flex-1">
                <div className="font-semibold text-ink text-sm">{s.title}</div>
                <div className="text-xs text-slate">{s.desc}</div>
              </div>
              <div className="text-right">
                <div className="text-xs font-medium text-ink">{s.status}</div>
                {s.done !== null && (
                  <span className={`text-[10px] font-semibold ${s.done ? 'text-good' : 'text-brass'}`}>
                    {s.done ? '✅ Sudah diisi' : '⚠️ Belum diisi'}
                  </span>
                )}
              </div>
            </Link>
          ))}
        </div>
      </main>
    </div>
  );
}
