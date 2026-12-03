// Katalog layanan untuk halaman Beranda / Layanan. Satu sumber data supaya
// "Akses Cepat" dan "Semua Layanan" selalu konsisten, dan difilter per role.
import { hasAccess } from '@/lib/access';

export type Service = { href: string; label: string; icon: string; tint: string; roles: string[]; group: string };

const ALL = ['admin', 'front_office', 'fnb', 'housekeeping', 'finance'];

export const SERVICES: Service[] = [
  { href: '/reservations', label: 'Reservasi', icon: '📖', tint: 'bg-blue-50', roles: ['admin', 'front_office'], group: 'Front Office' },
  { href: '/front-desk', label: 'Front Desk', icon: '🛎️', tint: 'bg-amber-50', roles: ['admin', 'front_office'], group: 'Front Office' },
  { href: '/room-status', label: 'Status Kamar', icon: '🛏️', tint: 'bg-green-50', roles: ['admin', 'front_office', 'housekeeping'], group: 'Front Office' },
  { href: '/guests/history', label: 'Data Tamu', icon: '👥', tint: 'bg-purple-50', roles: ['admin', 'front_office'], group: 'Front Office' },
  { href: '/channel-manager', label: 'Channel Manager', icon: '🌐', tint: 'bg-sky-50', roles: ['admin', 'front_office'], group: 'Front Office' },
  { href: '/housekeeping', label: 'Housekeeping', icon: '🧹', tint: 'bg-teal-50', roles: ['admin', 'housekeeping', 'front_office'], group: 'Operasional' },
  { href: '/fnb/pos', label: 'F&B POS', icon: '🍽️', tint: 'bg-orange-50', roles: ['admin', 'fnb'], group: 'Operasional' },
  { href: '/billing', label: 'Billing / Folio', icon: '🧾', tint: 'bg-rose-50', roles: ['admin', 'front_office', 'finance'], group: 'Kasir' },
  { href: '/reports/summary-of-sales', label: 'Cashier', icon: '💰', tint: 'bg-yellow-50', roles: ['admin', 'front_office', 'finance'], group: 'Kasir' },
  { href: '/shifts', label: 'Shift Kasir', icon: '⏱️', tint: 'bg-indigo-50', roles: ['admin', 'front_office', 'finance'], group: 'Kasir' },
  { href: '/general-cashier', label: 'General Cashier', icon: '🏦', tint: 'bg-emerald-50', roles: ['admin', 'finance'], group: 'Kasir' },
  { href: '/reports/night-audit', label: 'Night Audit', icon: '🌙', tint: 'bg-slate-100', roles: ['admin', 'front_office', 'finance'], group: 'Laporan' },
  { href: '/laporan', label: 'Laporan', icon: '📊', tint: 'bg-cyan-50', roles: ['admin', 'front_office', 'finance'], group: 'Laporan' },
  { href: '/ar', label: 'Piutang (AR)', icon: '📇', tint: 'bg-lime-50', roles: ['admin', 'finance'], group: 'Keuangan' },
  { href: '/ap', label: 'Hutang (AP)', icon: '📤', tint: 'bg-red-50', roles: ['admin', 'finance'], group: 'Keuangan' },
  { href: '/gl', label: 'Buku Besar (GL)', icon: '📚', tint: 'bg-fuchsia-50', roles: ['admin', 'finance'], group: 'Keuangan' },
  { href: '/budget', label: 'Budget', icon: '🎯', tint: 'bg-pink-50', roles: ['admin', 'finance'], group: 'Keuangan' },
  { href: '/setup', label: 'Setup Awal', icon: '⚙️', tint: 'bg-gray-100', roles: ['admin'], group: 'Pengaturan' },
  { href: '/pengguna', label: 'Manajemen Pengguna', icon: '🔐', tint: 'bg-violet-50', roles: [], group: 'Pengaturan' },
  { href: '/dashboard', label: 'Dashboard Lengkap', icon: '🏨', tint: 'bg-stone-100', roles: ALL, group: 'Pengaturan' }
];

export function servicesForRole(role: string) {
  return SERVICES.filter((s) => hasAccess(role, s.roles));
}
