import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import { completeCheckIn } from '../../actions';
import { redirect } from 'next/navigation';

export default async function CheckInPage({ params }: { params: { reservationId: string } }) {
  const profile = await getProfile();
  const supabase = createClient();

  const { data: reservation } = await supabase
    .from('reservations')
    .select('*, guests(*), rooms(id, room_number, room_types(name))')
    .eq('id', params.reservationId)
    .single();

  if (!reservation) {
    return <div className="p-8">Reservasi tidak ditemukan.</div>;
  }

  const lengthOfStay = Math.max(
    1,
    Math.round((new Date(reservation.check_out_date).getTime() - new Date(reservation.check_in_date).getTime()) / 86400000)
  );

  const action = completeCheckIn.bind(null, reservation.id, reservation.rooms.id, reservation.guests.id);

  async function submit(formData: FormData) {
    'use server';
    await action(formData);
    redirect('/reservations');
  }

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-2xl">
        <h1 className="font-display text-2xl text-ink mb-1">🪪 Kartu Registrasi Tamu — Check-In</h1>
        <p className="text-slate text-sm mb-6">
          Lengkapi identitas tamu sesuai KTP/Paspor sebelum menyerahkan kunci kamar (SOP registrasi tamu)
        </p>

        <div className="bg-mist rounded-lg p-4 mb-6 text-sm grid grid-cols-2 gap-2">
          <div><span className="text-slate">Register No:</span> <strong>{reservation.id.slice(0, 8).toUpperCase()}</strong></div>
          <div><span className="text-slate">Length of Stay:</span> <strong>{lengthOfStay} Night/s</strong></div>
          <div><span className="text-slate">Kamar:</span> <strong>{reservation.rooms.room_number}</strong> — {reservation.rooms.room_types?.name}</div>
          <div><span className="text-slate">Rate:</span> <strong>Rp {Number(reservation.room_rate).toLocaleString('id-ID')}</strong></div>
          <div><span className="text-slate">Check-in:</span> {reservation.check_in_date}</div>
          <div><span className="text-slate">Check-out:</span> {reservation.check_out_date}</div>
          <div><span className="text-slate">Dewasa/Anak:</span> {reservation.adults} / {reservation.children}</div>
          <div><span className="text-slate">Sumber:</span> {reservation.source || '—'}</div>
        </div>

        <form action={submit} className="bg-white rounded-lg border border-line p-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate mb-1">Nama Tamu</label>
            <input value={reservation.guests.full_name} disabled className="w-full border border-line rounded px-3 py-2 bg-mist text-slate" />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate mb-1">Jenis Identitas *</label>
              <select name="id_type" required defaultValue={reservation.guests.id_type || ''} className="w-full border border-line rounded px-3 py-2">
                <option value="" disabled>Pilih…</option>
                <option value="KTP">KTP</option>
                <option value="SIM">SIM</option>
                <option value="Paspor">Paspor</option>
                <option value="Lainnya">Lainnya</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate mb-1">Nomor Identitas *</label>
              <input name="id_number" required defaultValue={reservation.guests.id_number || ''} className="w-full border border-line rounded px-3 py-2" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate mb-1">Tempat Terbit Identitas (Issued)</label>
              <input name="id_issued_place" defaultValue={reservation.guests.id_issued_place || ''} className="w-full border border-line rounded px-3 py-2" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate mb-1">Tanggal Terbit</label>
              <input type="date" name="id_issued_date" defaultValue={reservation.guests.id_issued_date || ''} className="w-full border border-line rounded px-3 py-2" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate mb-1">Kebangsaan</label>
              <input name="nationality" defaultValue={reservation.guests.nationality || 'Indonesia'} className="w-full border border-line rounded px-3 py-2" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate mb-1">No. Telepon</label>
              <input name="phone" defaultValue={reservation.guests.phone || ''} className="w-full border border-line rounded px-3 py-2" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate mb-1">Alamat Domisili</label>
            <textarea name="address" defaultValue={reservation.guests.address || ''} rows={2} className="w-full border border-line rounded px-3 py-2" />
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate mb-1">City/Country</label>
              <input name="city_country" defaultValue={reservation.guests.city_country || ''} className="w-full border border-line rounded px-3 py-2" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate mb-1">Profession</label>
              <input name="profession" defaultValue={reservation.guests.profession || ''} className="w-full border border-line rounded px-3 py-2" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate mb-1">Birth Date</label>
              <input type="date" name="birth_date" defaultValue={reservation.guests.birth_date || ''} className="w-full border border-line rounded px-3 py-2" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate mb-1">Email (opsional)</label>
            <input type="email" name="email" defaultValue={reservation.guests.email || ''} className="w-full border border-line rounded px-3 py-2" />
          </div>

          <div className="border-t border-line pt-4">
            <div className="text-xs font-semibold text-slate uppercase mb-3">Detail Kunjungan (Master Guest Bill)</div>

            <div className="grid grid-cols-2 gap-4 mb-4">
              <div>
                <label className="block text-xs font-semibold text-slate mb-1">Purpose of Visit</label>
                <select name="purpose_of_visit" defaultValue={reservation.purpose_of_visit || 'Leisure'} className="w-full border border-line rounded px-3 py-2">
                  <option value="Leisure">Leisure</option>
                  <option value="Business">Business</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate mb-1">C/I Type</label>
                <select name="ci_type" defaultValue={reservation.ci_type || 'Domestic'} className="w-full border border-line rounded px-3 py-2">
                  <option value="Domestic">Domestic</option>
                  <option value="Foreign">Foreign</option>
                </select>
              </div>
            </div>

            <div className="mb-4">
              <label className="block text-xs font-semibold text-slate mb-1">Perusahaan (opsional)</label>
              <input name="company" defaultValue={reservation.company || ''} className="w-full border border-line rounded px-3 py-2" />
            </div>

            <div className="grid grid-cols-3 gap-4 mb-4">
              <div>
                <label className="block text-xs font-semibold text-slate mb-1">Extra Bed</label>
                <input type="number" name="extra_bed" defaultValue={reservation.extra_bed || 0} min={0} className="w-full border border-line rounded px-3 py-2" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate mb-1">Extra Bed Charge (Rp)</label>
                <input type="number" name="extra_bed_charge" defaultValue={reservation.extra_bed_charge || 0} className="w-full border border-line rounded px-3 py-2" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate mb-1">Diskon (%)</label>
                <input type="number" name="discount_percent" defaultValue={reservation.discount_percent || 0} className="w-full border border-line rounded px-3 py-2" />
              </div>
            </div>

            <div className="flex gap-6">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="breakfast_included" defaultChecked={reservation.breakfast_included ?? true} /> Termasuk Breakfast
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="cash_transaction" defaultChecked={reservation.cash_transaction ?? false} /> Cash Transaction
              </label>
            </div>

            <div className="grid grid-cols-2 gap-4 mt-4">
              <div>
                <label className="block text-xs font-semibold text-slate mb-1">Code</label>
                <div className="flex gap-4 pt-2">
                  <label className="flex items-center gap-1.5 text-sm">
                    <input type="radio" name="booking_code_type" value="Resv" defaultChecked={(reservation.booking_code_type || 'Walk In') === 'Resv'} /> Resv.
                  </label>
                  <label className="flex items-center gap-1.5 text-sm">
                    <input type="radio" name="booking_code_type" value="Walk In" defaultChecked={(reservation.booking_code_type || 'Walk In') === 'Walk In'} /> Walk In
                  </label>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate mb-1">Charge</label>
                <select name="charge_type" defaultValue={reservation.charge_type || 'Personal Account'} className="w-full border border-line rounded px-3 py-2">
                  <option value="Personal Account">Personal Account</option>
                  <option value="Company Account">Company Account</option>
                </select>
              </div>
            </div>

            <div className="mt-4">
              <label className="block text-xs font-semibold text-slate mb-1">Remarks</label>
              <input name="remarks" defaultValue={reservation.remarks || ''} className="w-full border border-line rounded px-3 py-2" />
            </div>
          </div>

          <button type="submit" className="w-full bg-ink text-white py-2.5 rounded font-semibold">
            ✅ Selesaikan Check-In & Serahkan Kunci
          </button>
        </form>
      </main>
    </div>
  );
}
