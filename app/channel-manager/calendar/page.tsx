import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import ChannelManagerTabs from '../ChannelManagerTabs';

const DAY_COUNT = 14;
const WEEKDAY_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

// Format tanggal pakai komponen tanggal LOKAL (bukan toISOString, yang konversi
// ke UTC dan bisa geser satu hari kalau server tidak di zona UTC) — mencegah
// bug "tanggal maju/mundur satu hari" di kalender.
function toDateStr(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export default async function ChannelManagerCalendarPage() {
  const profile = await getProfile();
  const supabase = createClient();

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days: { date: Date; str: string }[] = [];
  for (let i = 0; i < DAY_COUNT; i++) {
    const d = new Date(today);
    d.setDate(d.getDate() + i);
    days.push({ date: d, str: toDateStr(d) });
  }
  const rangeStart = days[0].str;
  const rangeEndExclusive = toDateStr(new Date(new Date(today).setDate(today.getDate() + DAY_COUNT)));

  const { data: roomTypes } = await supabase.from('room_types').select('id, name').order('name');
  const { data: rooms } = await supabase.from('rooms').select('id, room_type_id');
  const { data: reservations } = await supabase
    .from('reservations')
    .select('room_id, check_in_date, check_out_date')
    .in('status', ['booked', 'checked_in'])
    .lt('check_in_date', rangeEndExclusive)
    .gt('check_out_date', rangeStart);
  const { data: arrivals } = await supabase
    .from('ota_bookings')
    .select('guest_name, check_in_date, ota_channels(name), room_types(name)')
    .eq('status', 'approved')
    .gte('check_in_date', rangeStart)
    .lt('check_in_date', rangeEndExclusive)
    .order('check_in_date');

  const roomTypeOf = new Map<string, string>();
  const roomCountByType = new Map<string, number>();
  for (const r of rooms ?? []) {
    roomTypeOf.set(r.id, r.room_type_id);
    roomCountByType.set(r.room_type_id, (roomCountByType.get(r.room_type_id) ?? 0) + 1);
  }

  // occupiedByDay[dayStr] = Set of roomId yang terisi hari itu
  const occupiedByDay = new Map<string, Set<string>>();
  for (const day of days) occupiedByDay.set(day.str, new Set());
  for (const res of reservations ?? []) {
    for (const day of days) {
      if (day.str >= res.check_in_date && day.str < res.check_out_date) {
        occupiedByDay.get(day.str)!.add(res.room_id);
      }
    }
  }

  function availableCount(roomTypeId: string, dayStr: string) {
    const total = roomCountByType.get(roomTypeId) ?? 0;
    const occupiedSet = occupiedByDay.get(dayStr) ?? new Set();
    let occupied = 0;
    for (const roomId of occupiedSet) {
      if (roomTypeOf.get(roomId) === roomTypeId) occupied += 1;
    }
    return Math.max(0, total - occupied);
  }

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-6xl">
        <h1 className="font-display text-2xl text-ink mb-1">🌐 Channel Manager OTA</h1>
        <p className="text-slate text-sm mb-6">Ketersediaan kamar 14 hari ke depan, per tipe kamar — dipakai sebagai acuan sebelum buka/tutup jual di channel tertentu.</p>

        <ChannelManagerTabs />

        <div className="bg-white rounded-lg border border-line overflow-x-auto mb-6">
          <table className="text-sm border-collapse min-w-full">
            <thead>
              <tr>
                <th className="text-left px-4 py-2 text-xs uppercase text-slate bg-mist sticky left-0">Tipe Kamar</th>
                {days.map((d) => (
                  <th key={d.str} className="px-2 py-2 text-xs text-slate bg-mist text-center min-w-[56px]">
                    <div>{WEEKDAY_ID[d.date.getDay()]}</div>
                    <div className="font-semibold text-ink">{String(d.date.getDate()).padStart(2, '0')}/{String(d.date.getMonth() + 1).padStart(2, '0')}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(roomTypes ?? []).map((rt: any) => (
                <tr key={rt.id} className="border-t border-line">
                  <td className="px-4 py-2 font-medium text-ink bg-white sticky left-0">
                    {rt.name}
                    <div className="text-[11px] text-slate font-normal">{roomCountByType.get(rt.id) ?? 0} kamar</div>
                  </td>
                  {days.map((d) => {
                    const avail = availableCount(rt.id, d.str);
                    const total = roomCountByType.get(rt.id) ?? 0;
                    const soldOut = total > 0 && avail === 0;
                    const low = total > 0 && avail > 0 && avail <= Math.max(1, Math.round(total * 0.2));
                    return (
                      <td key={d.str} className="px-1 py-2 text-center">
                        <span
                          className={`inline-block w-full rounded px-1.5 py-1 text-xs font-semibold ${
                            soldOut ? 'bg-red-100 text-bad' : low ? 'bg-amber-100 text-amber-800' : 'bg-green-50 text-good'
                          }`}
                        >
                          {avail}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
              {(!roomTypes || roomTypes.length === 0) && (
                <tr><td colSpan={DAY_COUNT + 1} className="px-4 py-6 text-center text-slate text-xs">Belum ada tipe kamar terdaftar.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-slate mb-6">
          Angka menunjukkan jumlah kamar tersedia (belum terisi reservasi) pada tanggal tsb. 🟩 tersedia cukup · 🟨 sisa sedikit · 🟥 sold out.
        </p>

        {/* UPCOMING ARRIVALS FROM OTA */}
        <div className="bg-white rounded-lg border border-line overflow-hidden">
          <div className="px-4 py-3 font-semibold text-sm text-ink bg-mist">Kedatangan dari OTA (14 Hari ke Depan)</div>
          <div className="divide-y divide-line">
            {(arrivals ?? []).map((a: any, i: number) => (
              <div key={i} className="px-4 py-2.5 text-sm flex items-center justify-between">
                <div>
                  <span className="font-medium text-ink">{a.check_in_date}</span> — {a.guest_name}
                  <span className="text-xs text-slate ml-2">{a.room_types?.name ?? '—'}</span>
                </div>
                <span className="text-xs text-slate">{a.ota_channels?.name}</span>
              </div>
            ))}
            {(!arrivals || arrivals.length === 0) && (
              <div className="px-4 py-6 text-center text-slate text-xs">Belum ada kedatangan terjadwal dari OTA dalam 14 hari ke depan.</div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
