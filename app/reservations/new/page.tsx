import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import { createReservation } from '../actions';
import { redirect } from 'next/navigation';

export default async function NewReservationPage({ searchParams }: { searchParams: { room?: string } }) {
  const profile = await getProfile();
  const supabase = createClient();

  const { data: rooms } = await supabase
    .from('rooms')
    .select('id, room_number, status, room_types(name, base_rate)')
    .neq('status', 'ooo')
    .order('room_number');

  const preselectedRoom = searchParams.room;

  async function action(formData: FormData) {
    'use server';
    await createReservation(formData);
    redirect('/reservations');
  }

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-2xl">
        <h1 className="font-display text-2xl text-ink mb-1">Booking Baru</h1>
        <p className="text-slate text-sm mb-6">Buat reservasi tamu baru</p>

        <form action={action} className="bg-white rounded-lg border border-line p-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate mb-1">Nama Tamu</label>
            <input name="guest_name" required className="w-full border border-line rounded px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate mb-1">No. Telepon</label>
            <input name="phone" className="w-full border border-line rounded px-3 py-2" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate mb-1">Tanggal Check-in</label>
              <input type="date" name="check_in_date" required className="w-full border border-line rounded px-3 py-2" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate mb-1">Tanggal Check-out</label>
              <input type="date" name="check_out_date" required className="w-full border border-line rounded px-3 py-2" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate mb-1">Kamar</label>
            <select name="room_id" required defaultValue={preselectedRoom || ''} className="w-full border border-line rounded px-3 py-2">
              <option value="" disabled>Pilih kamar…</option>
              {rooms?.map((r: any) => (
                <option key={r.id} value={r.id}>
                  {r.room_number} — {r.room_types?.name} (Rp {r.room_types?.base_rate?.toLocaleString('id-ID')})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate mb-1">Dewasa</label>
              <input type="number" name="adults" defaultValue={1} min={1} className="w-full border border-line rounded px-3 py-2" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate mb-1">Anak</label>
              <input type="number" name="children" defaultValue={0} min={0} className="w-full border border-line rounded px-3 py-2" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate mb-1">Rate Kamar (Rp)</label>
              <input type="number" name="room_rate" required min={0} step="1" className="w-full border border-line rounded px-3 py-2" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate mb-1">Jenis Okupansi</label>
            <select name="occupancy_kind" className="w-full border border-line rounded px-3 py-2">
              <option value="transient">Transient (tamu bayar biasa)</option>
              <option value="complimentary">Complimentary</option>
              <option value="house_use">House Use</option>
              <option value="day_use">Day Use</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate mb-1">Sumber Booking</label>
            <input name="source" placeholder="Walk-in / OTA / Corporate" className="w-full border border-line rounded px-3 py-2" />
          </div>
          <button type="submit" className="bg-ink text-white px-5 py-2 rounded font-semibold">
            Simpan Booking
          </button>
        </form>
      </main>
    </div>
  );
}
