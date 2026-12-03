'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

const TABS = [
  {
    href: '/beranda', label: 'Beranda',
    icon: <svg viewBox="0 0 24 24" className="w-6 h-6" {...stroke}><path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /></svg>
  },
  {
    href: '/layanan', label: 'Layanan',
    icon: <svg viewBox="0 0 24 24" className="w-6 h-6" {...stroke}><path d="M12 3l9 5-9 5-9-5z" /><path d="M3 13l9 5 9-5" /><path d="M3 17.5l9 5 9-5" /></svg>
  },
  {
    href: '/aktivitas', label: 'Aktivitas',
    icon: <svg viewBox="0 0 24 24" className="w-6 h-6" {...stroke}><path d="M6 2h9l5 5v15H6z" /><path d="M14 2v6h6" /><path d="M9 13h7M9 17h7" /></svg>
  },
  {
    href: '/profil', label: 'Profil',
    icon: <svg viewBox="0 0 24 24" className="w-6 h-6" {...stroke}><circle cx="12" cy="12" r="10" /><circle cx="12" cy="10" r="3.2" /><path d="M5.8 19c1.6-3 4-4 6.2-4s4.6 1 6.2 4" /></svg>
  }
];

// Kerangka tampilan "aplikasi" (satu kolom + tab bar bawah) untuk Beranda,
// Layanan, Aktivitas, dan Profil.
export default function MobileShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="min-h-screen bg-gray-200">
      <div className="relative mx-auto max-w-md min-h-screen bg-[#FAFAFA] shadow-xl">
        <div className="pb-24">{children}</div>
        <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md bg-white border-t border-line flex">
          {TABS.map((t) => {
            const active = pathname === t.href;
            return (
              <Link
                key={t.href}
                href={t.href}
                className={`flex-1 flex flex-col items-center gap-0.5 py-2.5 text-xs ${active ? 'text-bad font-bold' : 'text-ink/80'}`}
              >
                {t.icon}
                {t.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
