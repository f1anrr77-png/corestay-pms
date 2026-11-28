'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/channel-manager', label: 'Dashboard', icon: '📊' },
  { href: '/channel-manager/channels', label: 'Channels', icon: '🔗' },
  { href: '/channel-manager/rates', label: 'Rates & Availability', icon: '💲' },
  { href: '/channel-manager/bookings', label: 'Bookings', icon: '🧾' },
  { href: '/channel-manager/calendar', label: 'Calendar', icon: '📅' },
  { href: '/channel-manager/reports', label: 'Reports', icon: '📈' }
];

// Sub-menu tab strip dipakai di semua halaman Channel Manager supaya alurnya
// konsisten dan sesuai standar modul Channel Manager di PMS hotel pada umumnya
// (Dashboard -> Channels -> Rates/ARI -> Bookings -> Calendar -> Reports).
export default function ChannelManagerTabs() {
  const pathname = usePathname();

  function isActive(href: string) {
    return pathname === href || pathname.startsWith(href + '/');
  }

  return (
    <div className="flex flex-wrap gap-1 border-b border-line mb-6 -mt-1">
      {TABS.map((tab) => {
        // "Dashboard" hanya aktif kalau path PERSIS '/channel-manager', bukan prefix,
        // supaya tidak ikut menyala di semua sub-halaman lain (bug umum kalau pakai startsWith saja).
        const active = tab.href === '/channel-manager' ? pathname === tab.href : isActive(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={`px-3.5 py-2 text-sm font-medium rounded-t-md -mb-px border-b-2 transition ${
              active
                ? 'border-ink text-ink font-semibold'
                : 'border-transparent text-slate hover:text-ink hover:border-line'
            }`}
          >
            <span className="mr-1.5">{tab.icon}</span>
            {tab.label}
          </Link>
        );
      })}
    </div>
  );
}
