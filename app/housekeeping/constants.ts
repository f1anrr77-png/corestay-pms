// Which department the new status is relayed/informed to — used to show
// "→ Info diteruskan ke: ..." on the housekeeping board after a change.
//
// NOTE: this used to live in actions.ts, but that file has 'use server' at
// the top — Next.js requires files with 'use server' to ONLY export async
// functions, not plain objects. That mismatch caused every Vercel build to
// fail with "A 'use server' file can only export async functions, found
// object." Moved here to fix it.
export const DEPARTMENT_RELAY: Record<string, string> = {
  vacant_clean: 'Front Office',
  inspected: 'Front Office',
  vacant_dirty: 'Housekeeping',
  ooo: 'Front Office & Maintenance'
};
