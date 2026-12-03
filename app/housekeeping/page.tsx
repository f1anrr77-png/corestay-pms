import { isFullAccess } from '@/lib/access';
import { getProfile, createClient } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import { updateRoomStatus } from './actions';
import { DEPARTMENT_RELAY } from './constants';

const STATUS_META: Record<string, { label: string; color: string; icon: string }> = {
  vacant_clean: { label: 'Vacant Clean', color: 'bg-green-100 text-green-800 border-green-300', icon: '✅' },
  vacant_dirty: { label: 'Vacant Dirty', color: 'bg-amber-100 text-amber-800 border-amber-300', icon: '🧹' },
  occupied: { label: 'Occupied', color: 'bg-blue-100 text-blue-800 border-blue-300', icon: '🛌' },
  inspected: { label: 'Inspected', color: 'bg-teal-100 text-teal-800 border-teal-300', icon: '🔍' },
  ooo: { label: 'Out of Order', color: 'bg-red-100 text-red-800 border-red-300', icon: '🚧' }
};

// Only these statuses are safe for Housekeeping staff to change directly.
// 'occupied' can only change via Check-in/Check-out (Front Office flow).
// 'ooo' can only be set/cleared explicitly, never as a side-effect of the cleaning cycle.
const CLEANING_CYCLE: Record<string, string> = {
  vacant_dirty: 'vacant_clean',
  vacant_clean: 'inspected',
  inspected: 'vacant_dirty'
};

export default async function HousekeepingPage() {
  const profile = await getProfile();
  const supabase = createClient();

  const canEdit = profile?.role === 'housekeeping' || isFullAccess(profile?.role);

  const { data: rooms } = await supabase
    .from('rooms')
    .select('id, room_number, floor, status, room_types(name)')
    .order('room_number');

  const summary = { vacant_clean: 0, vacant_dirty: 0, occupied: 0, inspected: 0, ooo: 0 } as Record<string, number>;
  for (const r of rooms ?? []) summary[r.status] = (summary[r.status] || 0) + 1;

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8">
        <h1 className="font-display text-2xl text-ink mb-1">🧹 Housekeeping</h1>
        <p className="text-slate text-sm mb-1">Status kebersihan kamar real-time</p>
        {!canEdit && (
          <p className="text-xs text-brass font-semibold mb-4">
            👁️ Mode lihat saja — perubahan status kamar hanya bisa dilakukan oleh staf Housekeeping atau Admin.
          </p>
        )}
        {canEdit && <div className="mb-4" />}

        <div className="flex gap-3 mb-6 text-xs">
          {Object.entries(STATUS_META).map(([key, meta]) => (
            <div key={key} className={`px-3 py-1.5 rounded-full border ${meta.color}`}>
              {meta.icon} {meta.label}: <strong>{summary[key] ?? 0}</strong>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {rooms?.map((r: any) => {
            const meta = STATUS_META[r.status];
            const nextStatus = CLEANING_CYCLE[r.status];
            const relay = DEPARTMENT_RELAY[r.status];

            return (
              <div key={r.id} className={`rounded-lg border-2 p-3 ${meta.color}`}>
                <div className="font-semibold text-lg">{r.room_number}</div>
                <div className="text-xs opacity-70 mb-2">{r.room_types?.name} · Lt {r.floor}</div>
                <div className="text-xs font-semibold mb-1">{meta.icon} {meta.label}</div>

                {relay && (
                  <div className="text-[10px] opacity-70 mb-2">→ Info ke: {relay}</div>
                )}

                {r.status === 'occupied' && (
                  <div className="text-[11px] opacity-70">Diubah otomatis lewat Check-in/Check-out</div>
                )}

                {canEdit && nextStatus && (
                  <form action={updateRoomStatus.bind(null, r.id, r.status, nextStatus)}>
                    <button className="text-xs underline">
                      {nextStatus === 'vacant_clean' ? 'Tandai Bersih' : nextStatus === 'inspected' ? 'Tandai Inspected' : 'Tandai Dirty'}
                    </button>
                  </form>
                )}

                {canEdit && r.status === 'ooo' && (
                  <form action={updateRoomStatus.bind(null, r.id, r.status, 'vacant_dirty')}>
                    <button className="text-xs underline">Kembalikan ke Layanan</button>
                  </form>
                )}

                {canEdit && (r.status === 'vacant_clean' || r.status === 'vacant_dirty' || r.status === 'inspected') && (
                  <form action={updateRoomStatus.bind(null, r.id, r.status, 'ooo')} className="mt-1">
                    <button className="text-[11px] underline text-bad">Tandai OOO (rusak/maintenance)</button>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
