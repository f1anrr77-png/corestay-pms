import { createClient } from '@/lib/supabase/server';
import Link from 'next/link';

type StatusMeta = {
  label: string;
  icon: string;
  gradient: string;
  ring: string;
  textClass: string;
  badgeClass: string;
};

const STATUS_META: Record<string, StatusMeta> = {
  occupied: {
    label: 'Occupied',
    icon: '🛌',
    gradient: 'from-[#1E3A6E] via-[#24478A] to-[#0F2249]',
    ring: 'ring-[#3B5FA8]/40',
    textClass: 'text-white',
    badgeClass: 'bg-white/15 text-white'
  },
  vacant_clean: {
    label: 'Vacant Clean',
    icon: '✅',
    gradient: 'from-[#0F7A5C] via-[#0E9A6E] to-[#075C42]',
    ring: 'ring-emerald-400/40',
    textClass: 'text-white',
    badgeClass: 'bg-white/15 text-white'
  },
  vacant_dirty: {
    label: 'Vacant Dirty',
    icon: '🧹',
    gradient: 'from-[#C98A1E] via-[#E0A421] to-[#9C6810]',
    ring: 'ring-amber-400/40',
    textClass: 'text-white',
    badgeClass: 'bg-white/15 text-white'
  },
  inspected: {
    label: 'Inspected',
    icon: '🔍',
    gradient: 'from-[#0E7C8A] via-[#149BAC] to-[#075A64]',
    ring: 'ring-teal-400/40',
    textClass: 'text-white',
    badgeClass: 'bg-white/15 text-white'
  },
  ooo: {
    label: 'Out of Order',
    icon: '🚧',
    gradient: 'from-[#7A1E24] via-[#9C242C] to-[#4A0F13]',
    ring: 'ring-red-400/40',
    textClass: 'text-white',
    badgeClass: 'bg-white/15 text-white'
  }
};

export default async function RoomStatusBoard({ compact = false }: { compact?: boolean }) {
  const supabase = createClient();

  const { data: rooms } = await supabase
    .from('rooms')
    .select('id, room_number, floor, status, room_types(name)')
    .order('room_number');

  const { data: activeReservations } = await supabase
    .from('reservations')
    .select('id, room_id, check_out_date, guests(full_name)')
    .eq('status', 'checked_in');

  const reservationByRoom = new Map<string, any>();
  for (const r of activeReservations ?? []) reservationByRoom.set(r.room_id, r);

  const summary: Record<string, number> = { occupied: 0, vacant_clean: 0, vacant_dirty: 0, inspected: 0, ooo: 0 };
  for (const r of rooms ?? []) summary[r.status] = (summary[r.status] || 0) + 1;

  function destinationFor(room: any) {
    if (room.status === 'occupied') {
      const res = reservationByRoom.get(room.id);
      return res ? `/billing/${res.id}` : '/reservations';
    }
    if (room.status === 'ooo') return '/housekeeping';
    if (room.status === 'vacant_clean') return `/reservations/new?room=${room.id}`;
    return '/housekeeping';
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2 mb-4">
        {Object.entries(STATUS_META).map(([key, meta]) => (
          <div
            key={key}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold text-white bg-gradient-to-br ${meta.gradient} shadow-sm`}
          >
            <span>{meta.icon}</span>
            <span>{meta.label}</span>
            <span className="opacity-80">· {summary[key] ?? 0}</span>
          </div>
        ))}
        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold text-ink bg-white border border-line shadow-sm">
          🏨 Total: {rooms?.length ?? 0}
        </div>
      </div>

      <div className={`grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 ${compact ? 'lg:grid-cols-8' : 'lg:grid-cols-6'} gap-3`}>
        {rooms?.map((r: any) => {
          const meta = STATUS_META[r.status];
          const res = reservationByRoom.get(r.id);
          const href = destinationFor(r);

          return (
            <Link
              key={r.id}
              href={href}
              className={`group relative rounded-xl ${compact ? 'p-3' : 'p-4'} bg-gradient-to-br ${meta.gradient} shadow-lg ring-1 ${meta.ring} hover:shadow-2xl hover:-translate-y-1 transition-all duration-200 overflow-hidden`}
            >
              <div className="absolute -top-8 -right-8 w-20 h-20 rounded-full bg-white/10 blur-xl" />

              <div className="relative flex items-center justify-between mb-2">
                <span className={`text-[9px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded-full ${meta.badgeClass}`}>
                  {r.room_types?.name ?? '—'}
                </span>
                <span className="text-[9px] font-semibold text-white/70">Lt {r.floor || '-'}</span>
              </div>

              <div className={`relative font-display ${compact ? 'text-2xl' : 'text-3xl'} font-bold mb-0.5 ${meta.textClass}`}>
                {r.room_number}
              </div>

              <div className="relative flex items-center gap-1 text-[11px] font-semibold text-white/90">
                <span>{meta.icon}</span>
                <span>{meta.label}</span>
              </div>

              {r.status === 'occupied' && res && !compact && (
                <div className="relative text-[10px] text-white/75 truncate mt-1 pt-1 border-t border-white/15">
                  {res.guests?.full_name} · s/d {res.check_out_date}
                </div>
              )}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
