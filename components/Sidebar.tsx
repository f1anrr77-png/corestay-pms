'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { APP_VERSION } from '@/lib/version';

type NavChild = { href: string; label: string };
type NavItem = { href: string; label: string; icon: string; roles: string[]; children?: NavChild[] };

const FRONT_OFFICE_NAV: NavItem[] = [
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
    // Menu "Cashier" — laporan kasir & akuntansi front office, sesuai standar
    // PMS hotel (Summary of Sales, Guest Ledger, Clerk Accountability, dst).
    href: '/reports/sales-summary', label: 'Cashier', icon: '💵', roles: ['admin','front_office','finance'],
    children: [
      { href: '/reports/sales-summary', label: 'Summary of Sales Report' },
      { href: '/reports/daily-room-sales', label: 'Daily Room Sales Report' },
      { href: '/reports/shift-closing', label: 'Front Office Cashier Report' },
      { href: '/reports/income-analysis', label: 'Income Analysis Report' },
      { href: '/reports/ar-statement', label: 'Account Receivable Transfer Statement' },
      { href: '/reports/clerk-accountability', label: 'Clerk Accountability Report' },
      { href: '/reports/guest-control-account', label: 'Guest Controll Account' },
      { href: '/reports/guest-ledger', label: 'Guest Ledger Report' },
      { href: '/reports/daily-revenue', label: 'Daily Revenue Report' },
      { href: '/reports/room-statistic-daily', label: 'Room Statistic Report' },
      { href: '/reports/room-count-sheet', label: 'Room Count Sheet' },
      { href: '/reports/corrections', label: 'Guest Bill Correction Report' },
      { href: '/reports/transactions-by-room', label: 'Guest Transaction (Sort By Room)' },
      { href: '/reports/transactions-by-cashier', label: 'Guest Transaction Report (Sort By Cashier)' },
      { href: '/reports/keycard-log', label: 'KeyCard Log Report' },
      { href: '/reports/room-card-deposit', label: 'Room Card Deposit Report' }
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
      { href: '/fnb/pos?outlet=Laundry', label: 'Laundry' }
    ]
  },
  { href: '/reservations', label: 'Reservasi', icon: '📖', roles: ['admin','front_office'] },
  { href: '/channel-manager', label: 'Channel Manager OTA', icon: '🌐', roles: ['admin','front_office'] },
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
      { href: '/reports/night-audit', label: 'Night Audit Report' },
      { href: '/reports/department-sales', label: 'Departemen Sales' }
    ]
  },
  {
    href: '/setup', label: 'Setup Awal', icon: '⚙️', roles: ['admin'],
    children: [
      { href: '/rooms', label: 'Master Kamar' },
      { href: '/gl', label: 'Chart of Accounts' },
      { href: '/ap', label: 'Data Vendor' },
      { href: '/ar', label: 'Data Perusahaan (AR)' },
      { href: '/budget', label: 'Budget Bulanan' },
      { href: '/shifts', label: 'Shift Kasir' }
    ]
  }
];

const BACK_OFFICE_NAV: NavItem[] = [
  { href: '/dashboard', label: 'Dashboard', icon: '🏨', roles: ['admin','finance'] },
  { href: '/ap', label: 'Accounts Payable', icon: '📤', roles: ['admin','finance'] },
  {
    href: '/ar', label: 'Accounts Receivable', icon: '📥', roles: ['admin','finance'],
    children: [
      { href: '/ar', label: 'Daftar Piutang' },
      { href: '/ar/approval', label: 'Kontrol Approve AR (City Ledger)' },
      { href: '/ar/print', label: 'Cetak AR Listing' }
    ]
  },
  { href: '/general-cashier', label: 'General Cashier', icon: '🏦', roles: ['admin','finance'] },
  {
    href: '/reports/sales-summary', label: 'Cashier', icon: '💵', roles: ['admin','finance'],
    children: [
      { href: '/reports/sales-summary', label: 'Summary of Sales Report' },
      { href: '/reports/daily-room-sales', label: 'Daily Room Sales Report' },
      { href: '/reports/shift-closing', label: 'Front Office Cashier Report' },
      { href: '/reports/income-analysis', label: 'Income Analysis Report' },
      { href: '/reports/ar-statement', label: 'Account Receivable Transfer Statement' },
      { href: '/reports/clerk-accountability', label: 'Clerk Accountability Report' },
      { href: '/reports/guest-control-account', label: 'Guest Controll Account' },
      { href: '/reports/guest-ledger', label: 'Guest Ledger Report' },
      { href: '/reports/daily-revenue', label: 'Daily Revenue Report' },
      { href: '/reports/room-statistic-daily', label: 'Room Statistic Report' },
      { href: '/reports/room-count-sheet', label: 'Room Count Sheet' },
      { href: '/reports/corrections', label: 'Guest Bill Correction Report' },
      { href: '/reports/transactions-by-room', label: 'Guest Transaction (Sort By Room)' },
      { href: '/reports/transactions-by-cashier', label: 'Guest Transaction Report (Sort By Cashier)' },
      { href: '/reports/keycard-log', label: 'KeyCard Log Report' },
      { href: '/reports/room-card-deposit', label: 'Room Card Deposit Report' }
    ]
  },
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
      { href: '/reports/night-audit', label: 'Night Audit Report' },
      { href: '/reports/department-sales', label: 'Departemen Sales' },
      { href: '/reports/monthly', label: 'Laporan Bulanan' }
    ]
  },
  { href: '/rooms', label: 'Master Kamar', icon: '🚪', roles: ['admin','finance'] }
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
  const supabase = createClient();
  const [property, setProperty] = useState<{ name: string; logo_url: string | null } | null>(propertyProp);

  useEffect(() => {
    // Fallback only: if a page hasn't been updated to pass the `property` prop yet,
    // keep the old client-side fetch so nothing breaks. Once every page passes
    // `property`, this effect never runs (propertyProp is already set).
    if (propertyProp) { setProperty(propertyProp); return; }
    let active = true;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data: profile } = await supabase.from('profiles').select('property_id').eq('id', user.id).single();
      if (!profile?.property_id) return;
      const { data: prop } = await supabase.from('properties').select('name, logo_url').eq('id', profile.property_id).single();
      if (active && prop) setProperty(prop);
    })();
    return () => { active = false; };
  }, [propertyProp]);

  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  function isChildActive(item: NavItem) {
    return item.children?.some((c) => pathname.startsWith(c.href)) ?? false;
  }
  function isExpanded(item: NavItem) {
    return expanded[item.label] ?? isChildActive(item);
  }
  function toggleExpand(label: string) {
    setExpanded((prev) => ({ ...prev, [label]: !(prev[label] ?? false) }));
  }

  const canSeeBackOffice = role === 'admin' || role === 'finance';
  const requestedView = searchParams.get('view');
  const view: 'front' | 'back' =
    requestedView === 'back' || requestedView === 'front'
      ? requestedView
      : role === 'finance'
      ? 'back'
      : 'front';

  const nav = view === 'back' ? BACK_OFFICE_NAV : FRONT_OFFICE_NAV;

  async function logout() {
    await supabase.auth.signOut();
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
          .filter((item) => item.roles.includes(role))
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
                      const childActive = pathname.startsWith(child.href);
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
