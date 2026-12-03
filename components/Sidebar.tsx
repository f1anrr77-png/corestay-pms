'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { logoutAction } from '@/lib/auth/actions';
import { APP_VERSION } from '@/lib/version';
import { hasAccess, isFullAccess } from '@/lib/access';

type NavChild = { href: string; label: string };
type NavItem = { href: string; label: string; icon: string; roles: string[]; children?: NavChild[] };

const FRONT_OFFICE_NAV: NavItem[] = [
  { href: '/beranda', label: 'Beranda', icon: '🏠', roles: ['front_office','fnb','housekeeping','finance'] },
  { href: '/pengguna', label: 'Manajemen Pengguna', icon: '🔐', roles: [] }, // hanya Owner/GM/Admin
  { href: '/dashboard', label: 'Dashboard', icon: '🏨', roles: ['admin','front_office','fnb','housekeeping','finance'] },
  {
    // Menu "Reception" — dirapikan sesuai standar PMS hotel (System/Setup/
    // Transaction/Reception/Cashier/Report/Closing). Berisi semua VIEW &
    // REPORT operasional front office yang sifatnya read-only/monitoring —
    // pembuatan transaksi baru tetap di menu Transaction/Reservasi.
    // Room Status yang sebelumnya jadi menu utama sendiri, sekarang jadi
    // submenu di sini (Room Status View) supaya menu utama tidak dobel.
    href: '/room-status', label: 'Reception', icon: '🛎️', roles: ['admin','front_office','housekeeping'],
    children: [
      { href: '/room-status', label: 'Room Status View' },
      { href: '/reports/room-status', label: 'Room Status Report' },
      { href: '/front-desk#inhouse', label: 'Guest In House' },
      { href: '/reservations/chart', label: 'Reservation Chart' },
      { href: '/front-desk#arrivals', label: 'Arrival List' },
      { href: '/front-desk#departures', label: 'Departure List' },
      { href: '/reports/cancellations', label: 'Cancellation List' },
      { href: '/reports/no-show', label: 'No Show List' },
      { href: '/reports/expected', label: 'Expected Arrival' },
      { href: '/reports/expected', label: 'Expected Departure' },
      { href: '/reports/availability', label: 'Room Availability' },
      { href: '/reports/room-statistics', label: 'Monthly Room Statistic' },
      { href: '/guests/history', label: 'Guest History Card' }
    ]
  },
  {
    href: '/front-desk', label: 'Transaction', icon: '💼', roles: ['admin','front_office','fnb'],
    children: [
      { href: '/reservations/new', label: 'Room Reservation' },
      { href: '/front-desk#arrivals', label: 'Guest Check In' },
      { href: '/front-desk', label: 'Master Guest Bill' },
      { href: '/front-desk#departures', label: 'Guest Check Out' },
      { href: '/reports/night-audit', label: 'Room Posting (Nite Auditor)' },
      { href: '/fnb/pos?outlet=Restaurant', label: 'Restaurant' },
      { href: '/fnb/pos?outlet=Room+Service', label: 'Room Service' },
      { href: '/fnb/pos?outlet=Lounge', label: 'Lounge' },
      { href: '/fnb/pos?outlet=Banquet', label: 'Banquet' },
      { href: '/fnb/pos?outlet=Minibar', label: 'Minibar' },
      { href: '/fnb/pos?outlet=Laundry', label: 'Laundry' },
      { href: '/housekeeping', label: 'Update Room Status' }
    ]
  },
  {
    // Menu "Cashier" — mengikuti struktur menu Cashier PMS hotel standar.
    // Beberapa item memakai ulang halaman yang sudah ada (FO Cash Report,
    // Departemen Sales, Room Statistic, Corrections) supaya tidak ada data/halaman ganda.
    href: '/reports/summary-of-sales', label: 'Cashier', icon: '💰', roles: ['admin','front_office','finance'],
    children: [
      { href: '/reports/summary-of-sales', label: 'Summary of Sales Report' },
      { href: '/reports/daily-room-sales', label: 'Daily Room Sales Report' },
      { href: '/reports/shift-closing', label: 'Front Office Cashier Report' },
      { href: '/reports/income-analysis', label: 'Income Analysis Report' },
      { href: '/reports/ar-transfer-statement', label: 'Account Receivable Transfer Statement' },
      { href: '/reports/clerk-accountability', label: 'Clerk Accountability Report' },
      { href: '/reports/guest-control-account', label: 'Guest Control Account' },
      { href: '/reports/guest-ledger', label: 'Guest Ledger Report' },
      { href: '/reports/department-sales', label: 'Daily Revenue Report' },
      { href: '/reports/room-statistics', label: 'Room Statistic Report' },
      { href: '/reports/room-count-sheet', label: 'Room Count Sheet' },
      { href: '/reports/corrections', label: 'Guest Bill Correction Report' },
      { href: '/reports/guest-transactions?sort=room', label: 'Guest Transaction (Sort By Room)' },
      { href: '/reports/guest-transactions?sort=cashier', label: 'Guest Transaction Report (Sort By Cashier)' },
      { href: '/cashier/keycard-log', label: 'KeyCard Log Report' },
      { href: '/cashier/room-card-deposit', label: 'Room Card Deposit Report' }
    ]
  },
  { href: '/reservations', label: 'Reservasi', icon: '📖', roles: ['admin','front_office'] },
  {
    // Menu "Channel Manager OTA" — dipecah jadi sub menu sesuai alur standar
    // Channel Manager di PMS hotel: Dashboard (ringkasan) -> Channels (koneksi
    // OTA) -> Rates & Availability/ARI (rate & jatah kamar per channel) ->
    // Bookings (approval booking masuk) -> Calendar (tape chart ketersediaan) ->
    // Reports (performa per channel).
    href: '/channel-manager', label: 'Channel Manager OTA', icon: '🌐', roles: ['admin','front_office'],
    children: [
      { href: '/channel-manager', label: 'Dashboard' },
      { href: '/channel-manager/channels', label: 'Channels' },
      { href: '/channel-manager/rates', label: 'Rates & Availability' },
      { href: '/channel-manager/bookings', label: 'Bookings' },
      { href: '/channel-manager/calendar', label: 'Calendar' },
      { href: '/channel-manager/reports', label: 'Reports' }
    ]
  },
  {
    href: '/fnb/pos', label: 'F&B', icon: '🍽️', roles: ['admin','fnb','front_office'],
    children: [
      { href: '/fnb/pos', label: 'Point of Sale' },
      { href: '/fnb/menu', label: 'Menu Master' }
    ]
  },
  { href: '/housekeeping', label: 'Housekeeping', icon: '🧹', roles: ['admin','housekeeping','front_office'] },
  {
    href: '/laporan', label: 'Laporan', icon: '📊', roles: ['admin','front_office','fnb','finance'],
    children: [
      { href: '/reports/shift-closing', label: 'FO Cash Report' },
      { href: '/reports/night-audit', label: 'Night Audit Report' },
      { href: '/reports/department-sales', label: 'Departemen Sales' },
      { href: '/reports/corrections', label: 'Guest Bill Correction' }
    ]
  },
  {
    href: '/setup', label: 'Setup Awal', icon: '⚙️', roles: ['admin'],
    children: [
      { href: '/rooms', label: 'Master Kamar' },
      { href: '/fnb/menu', label: 'F&B Menu Master' },
      { href: '/gl', label: 'Chart of Accounts' },
      { href: '/ap', label: 'Data Vendor' },
      { href: '/ar', label: 'Data Perusahaan (AR)' },
      { href: '/budget', label: 'Budget Bulanan' },
      { href: '/shifts', label: 'Shift Kasir' },
      { href: '/channel-manager', label: 'Channel OTA' }
    ]
  }
];

const BACK_OFFICE_NAV: NavItem[] = [
  { href: '/beranda', label: 'Beranda', icon: '🏠', roles: ['admin','finance'] },
  { href: '/dashboard', label: 'Dashboard', icon: '🏨', roles: ['admin','finance'] },
  { href: '/ap', label: 'Accounts Payable', icon: '📤', roles: ['admin','finance'] },
  { href: '/ar', label: 'Accounts Receivable', icon: '📥', roles: ['admin','finance'] },
  { href: '/general-cashier', label: 'General Cashier', icon: '🏦', roles: ['admin','finance'] },
  {
    href: '/gl', label: 'General Ledger', icon: '📊', roles: ['admin','finance'],
    children: [
      { href: '/gl', label: 'Chart of Accounts & Jurnal' },
      { href: '/gl/laba-rugi', label: 'Laba Rugi' },
      { href: '/gl/neraca', label: 'Neraca' }
    ]
  },
  { href: '/budget', label: 'Budget', icon: '🎯', roles: ['admin','finance'] },
  {
    href: '/laporan', label: 'Laporan', icon: '📊', roles: ['admin','finance'],
    children: [
      { href: '/reports/shift-closing', label: 'FO Cash Report' },
      { href: '/reports/night-audit', label: 'Night Audit Report' },
      { href: '/reports/department-sales', label: 'Departemen Sales' },
      { href: '/reports/monthly', label: 'Laporan Bulanan' },
      { href: '/reports/corrections', label: 'Guest Bill Correction' }
    ]
  },
  {
    href: '/setup', label: 'Setup Awal', icon: '⚙️', roles: ['admin','finance'],
    children: [
      { href: '/rooms', label: 'Master Kamar' },
      { href: '/gl', label: 'Chart of Accounts' },
      { href: '/ap', label: 'Data Vendor' },
      { href: '/ar', label: 'Data Perusahaan (AR)' },
      { href: '/budget', label: 'Budget Bulanan' }
    ]
  }
];

export default function Sidebar({
  role,
  fullName,
  property: propertyProp = null
}: {
  role: string;
  fullName: string;
  // PERF FIX: property is now fetched ONCE server-side (in getProfile(), embedded
  // via the profiles -> properties join) and passed down as a prop. Sidebar no
  // longer does its own 3 sequential client-side round-trips
  // (auth.getUser -> profiles -> properties) on every page open/navigation.
  property?: { name: string; logo_url: string | null } | null;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const property = propertyProp ?? null;

  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  // Cocokkan path secara "boundary-aware" (bukan startsWith polos) supaya menu
  // seperti '/channel-manager' (Dashboard) tidak ikut menyala di semua sub-halaman
  // seperti '/channel-manager/channels', '/channel-manager/rates', dst.
  function hrefBoundaryMatch(href: string) {
    const clean = href.split('#')[0].split('?')[0];
    if (!clean) return false;
    return pathname === clean || pathname.startsWith(clean.endsWith('/') ? clean : `${clean}/`);
  }
  // Kalau beberapa child cocok sekaligus (mis. Dashboard '/channel-manager' dan
  // Channels '/channel-manager/channels' sama-sama "mengandung" path aktif),
  // yang dianggap aktif adalah yang hrefnya paling spesifik (paling panjang).
  function bestMatchingChild(item: NavItem): NavChild | null {
    const matches = item.children?.filter((c) => hrefBoundaryMatch(c.href)) ?? [];
    if (matches.length === 0) return null;
    return matches.reduce((best, c) => (c.href.length > best.href.length ? c : best));
  }
  function isChildActive(item: NavItem) {
    return bestMatchingChild(item) !== null;
  }
  function isExpanded(item: NavItem) {
    return expanded[item.label] ?? isChildActive(item);
  }
  function toggleExpand(label: string) {
    setExpanded((prev) => ({ ...prev, [label]: !(prev[label] ?? false) }));
  }

  const canSeeBackOffice = isFullAccess(role) || role === 'finance';
  const requestedView = searchParams.get('view');
  const view: 'front' | 'back' =
    requestedView === 'back' || requestedView === 'front'
      ? requestedView
      : role === 'finance'
      ? 'back'
      : 'front';

  const nav = view === 'back' ? BACK_OFFICE_NAV : FRONT_OFFICE_NAV;

  async function logout() {
    await logoutAction();
    router.push('/login');
    router.refresh();
  }

  return (
    <aside className="w-64 shrink-0 bg-ink min-h-screen flex flex-col">
      <div className="px-5 py-6">
        {property ? (
          <div className="flex items-center gap-2 mb-3">
            {property.logo_url ? (
              <img src={property.logo_url} alt={property.name} className="w-8 h-8 rounded object-cover" />
            ) : (
              <div className="w-8 h-8 rounded bg-white/10 flex items-center justify-center text-sm">🏨</div>
            )}
            <div className="text-white text-sm font-semibold leading-tight truncate">{property.name}</div>
          </div>
        ) : (
          <div className="text-brass tracking-[0.25em] text-[10px] font-semibold">HOTEL PMS</div>
        )}
        <div className="text-white font-display text-lg mt-1">{fullName}</div>
        <div className="text-white/40 text-xs capitalize">{role.replace('_', ' ')}</div>
      </div>

      {canSeeBackOffice && (
        <div className="px-3 pb-3">
          <div className="flex rounded-lg bg-white/10 p-1 text-xs font-semibold">
            <Link
              href={`${pathname}?view=front`}
              className={`flex-1 text-center py-1.5 rounded-md transition ${
                view === 'front' ? 'bg-white text-ink' : 'text-white/60 hover:text-white'
              }`}
            >
              🛎️ Front Office
            </Link>
            <Link
              href={`${pathname}?view=back`}
              className={`flex-1 text-center py-1.5 rounded-md transition ${
                view === 'back' ? 'bg-white text-ink' : 'text-white/60 hover:text-white'
              }`}
            >
              🗄️ Back Office
            </Link>
          </div>
        </div>
      )}

      <nav className="flex-1 px-3 space-y-1 overflow-y-auto">
        {nav
          .filter((item) => hasAccess(role, item.roles))
          .map((item) => {
            const parentHighlighted = pathname.startsWith(item.href) || isChildActive(item);
            const hasChildren = !!item.children?.length;
            const open = hasChildren && isExpanded(item);

            return (
              <div key={item.label}>
                <div
                  className={`flex items-center gap-2.5 px-3 py-2 rounded text-sm transition cursor-pointer ${
                    parentHighlighted ? 'bg-white text-ink font-semibold' : 'text-white/70 hover:bg-white/10'
                  }`}
                >
                  <Link href={item.href} className="flex items-center gap-2.5 flex-1 min-w-0">
                    <span className="text-lg leading-none">{item.icon}</span>
                    <span className="truncate">{item.label}</span>
                  </Link>
                  {hasChildren && (
                    <button
                      onClick={() => toggleExpand(item.label)}
                      className={`text-xs px-1 ${parentHighlighted ? 'text-ink' : 'text-white/50'}`}
                      aria-label="Toggle submenu"
                    >
                      {open ? '▾' : '▸'}
                    </button>
                  )}
                </div>

                {hasChildren && open && (
                  <div className="ml-4 mt-1 mb-1 pl-3 border-l border-white/15 space-y-0.5">
                    {item.children!.map((child) => {
                      const childActive = bestMatchingChild(item) === child;
                      return (
                        <Link
                          key={child.href + child.label}
                          href={child.href}
                          className={`block px-2 py-1.5 rounded text-xs transition ${
                            childActive ? 'bg-white/15 text-white font-semibold' : 'text-white/60 hover:text-white'
                          }`}
                        >
                          {child.label}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
      </nav>

      <div className="px-3 pb-3">
        <button
          onClick={logout}
          className="w-full text-left px-3 py-2 rounded text-sm text-white/70 hover:bg-white/10 flex items-center gap-2.5"
        >
          <span className="text-lg leading-none">🚪</span> Keluar
        </button>
      </div>

      <div className="border-t border-white/10 px-5 py-4 flex items-center gap-2.5">
        <Image src="/logo.png" alt="Corestay" width={26} height={26} className="rounded-sm" />
        <div className="leading-tight">
          <div className="text-white text-xs font-semibold tracking-wide">Corestay PMS</div>
          <div className="text-white/40 text-[10px]">Property Management System · {APP_VERSION}</div>
        </div>
      </div>
    </aside>
  );
}
