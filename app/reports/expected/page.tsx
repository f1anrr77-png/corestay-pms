import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';

export default async function ExpectedArrivalDeparturePage({ searchParams }: { searchParams: { start?: string; end?: string } }) {
  const profile = await getProfile();
  const supabase = createClient();

  const today = new Date().toISOString().slice(0, 10);
  const start = searchParams.start || today;
  const nextWeek = new Date(today + 'T00:00:00');
  nextWeek.setDate(nextWeek.getDate() + 7);
  const end = searchParams.end || nextWeek.toISOString().slice(0, 10);

  const { data: expectedArrivals } = await supabase
    .from('reservations')
    .select('*, guests(full_name, phone), rooms(room_number)')
    .eq('status', 'booked')
    .gte('check_in_date', start)
    .lte('check_in_date', end)
    .order('check_in_date');

  const { data: expectedDepartures } = await supabase
    .from('reservations')
    .select('*, guests(full_name, phone), rooms(room_number)')
    .eq('status', 'checked_in')
    .gte('check_out_date', start)
    .lte('check_out_date', end)
    .order('check_out_date');

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-3xl">
        <h1 className="font-display text-2xl text-ink mb-1">📆 Expected Arrival / Departure</h1>
        <p className="text-slate text-sm mb-6">Perkiraan kedatangan &amp; keberangkatan ke depan (bukan cuma hari ini)</p>

        <form method="get" className="flex gap-2 mb-6">
          <input type="date" name="start" defaultValue={start} className="border border-line rounded px-3 py-2 text-sm" />
          <input type="date" name="end" defaultValue={end} className="border border-line rounded px-3 py-2 text-sm" />
          <button className="bg-ink text-white text-sm px-4 py-2 rounded font-semibold">Tampilkan</button>
        </form>

        <div className="grid grid-cols-2 gap-6">
          <div className="bg-white rounded-lg border border-line overflow-hidden">
            <div className="px-4 py-3 font-semibold text-sm text-ink bg-mist">📥 Expected Arrival ({expectedArrivals?.length ?? 0})</div>
            <div className="divide-y divide-line">
              {expectedArrivals?.map((r: any) => (
                <div key={r.id} className="px-4 py-2.5 text-sm">
                  <div className="font-medium">{r.guests?.full_name}</div>
                  <div className="text-xs text-slate">Kamar {r.rooms?.room_number} · {r.check_in_date}</div>
                </div>
              ))}
              {(!expectedArrivals || expectedArrivals.length === 0) && <div className="px-4 py-6 text-center text-slate text-xs">Tidak ada.</div>}
            </div>
          </div>

          <div className="bg-white rounded-lg border border-line overflow-hidden">
            <div className="px-4 py-3 font-semibold text-sm text-ink bg-mist">📤 Expected Departure ({expectedDepartures?.length ?? 0})</div>
            <div className="divide-y divide-line">
              {expectedDepartures?.map((r: any) => (
                <div key={r.id} className="px-4 py-2.5 text-sm">
                  <div className="font-medium">{r.guests?.full_name}</div>
                  <div className="text-xs text-slate">Kamar {r.rooms?.room_number} · {r.check_out_date}</div>
                </div>
              ))}
              {(!expectedDepartures || expectedDepartures.length === 0) && <div className="px-4 py-6 text-center text-slate text-xs">Tidak ada.</div>}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
