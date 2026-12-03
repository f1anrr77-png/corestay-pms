// Model akses: Owner, GM, dan Admin = FULL AKSES. Role lain dibatasi per departemen.
// File ini murni (tanpa import server) sehingga aman dipakai di middleware (Edge), Sidebar, dan halaman.
export const FULL_ACCESS_ROLES = ['owner', 'gm', 'admin'];

export const ROLE_LABEL: Record<string, string> = {
  owner: 'Owner',
  gm: 'General Manager',
  admin: 'Administrator',
  front_office: 'Front Office',
  fnb: 'Food & Beverage',
  housekeeping: 'Housekeeping',
  finance: 'Finance / Akunting'
};
export const ASSIGNABLE_ROLES = Object.keys(ROLE_LABEL);

export function isFullAccess(role?: string | null) {
  return !!role && FULL_ACCESS_ROLES.includes(role);
}

export function hasAccess(role: string | null | undefined, allowed: string[]) {
  return isFullAccess(role) || (!!role && allowed.includes(role));
}

// Halaman per departemen. Role full-access selalu boleh. Path yang tidak terdaftar
// (mis. /beranda, /layanan, /aktivitas, /profil, /dashboard, /api/...) terbuka untuk semua yang sudah login.
export const ROUTE_ACCESS: { prefix: string; roles: string[] }[] = [
  { prefix: '/reservations', roles: ['front_office'] },
  { prefix: '/front-desk', roles: ['front_office'] },
  { prefix: '/guests', roles: ['front_office'] },
  { prefix: '/channel-manager', roles: ['front_office'] },
  { prefix: '/cashier', roles: ['front_office', 'finance'] },
  { prefix: '/room-status', roles: ['front_office', 'housekeeping'] },
  { prefix: '/housekeeping', roles: ['front_office', 'housekeeping'] },
  { prefix: '/fnb', roles: ['fnb'] },
  { prefix: '/billing', roles: ['front_office', 'finance'] },
  { prefix: '/shifts', roles: ['front_office', 'finance'] },
  { prefix: '/reports', roles: ['front_office', 'finance'] },
  { prefix: '/laporan', roles: ['front_office', 'finance'] },
  { prefix: '/general-cashier', roles: ['finance'] },
  { prefix: '/ar', roles: ['finance'] },
  { prefix: '/ap', roles: ['finance'] },
  { prefix: '/gl', roles: ['finance'] },
  { prefix: '/budget', roles: ['finance'] },
  { prefix: '/rooms', roles: [] },
  { prefix: '/setup', roles: [] },
  { prefix: '/pengguna', roles: [] }
];

export function canAccessPath(role: string | null | undefined, pathname: string) {
  if (isFullAccess(role)) return true;
  const rule = ROUTE_ACCESS.find((r) => pathname === r.prefix || pathname.startsWith(r.prefix + '/'));
  if (!rule) return true;
  return !!role && rule.roles.includes(role);
}
