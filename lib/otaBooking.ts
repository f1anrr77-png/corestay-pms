// Shared by both the OTA webhook (auto-approve) and the manual Approve button on the
// Channel Manager page — this is the single place where an OTA booking actually turns
// into a real reservation and instantly blocks that room+date range from being sold
// again (by us or by another OTA channel). This is the "real-time" sync point.
export async function approveOtaBookingCore(
  supabase: any,
  bookingId: string,
  approvedByUserId: string | null
) {
  const { data: booking } = await supabase
    .from('ota_bookings')
    .select('*, ota_channels(name)')
    .eq('id', bookingId)
    .single();

  if (!booking) throw new Error('Booking OTA tidak ditemukan.');
  if (booking.status !== 'pending') throw new Error('Booking ini sudah diproses sebelumnya.');
  if (!booking.room_type_id) throw new Error('Tipe kamar pada booking OTA ini tidak dikenali di sistem.');

  // Find any room of the requested type that has no overlapping active reservation
  // for the requested dates — same anti-double-booking rule used by the manual
  // booking form, so OTA and walk-in/phone bookings can never collide.
  let roomsQuery = supabase
    .from('rooms')
    .select('id')
    .eq('room_type_id', booking.room_type_id)
    .neq('status', 'ooo');
  // Webhook memakai service role (tanpa RLS) -> batasi eksplisit ke property booking.
  if (booking.property_id) roomsQuery = roomsQuery.eq('property_id', booking.property_id);
  const { data: candidateRooms } = await roomsQuery;

  let chosenRoomId: string | null = null;
  for (const r of candidateRooms ?? []) {
    const { data: overlap } = await supabase
      .from('reservations')
      .select('id')
      .eq('room_id', r.id)
      .in('status', ['booked', 'checked_in'])
      .lt('check_in_date', booking.check_out_date)
      .gt('check_out_date', booking.check_in_date)
      .limit(1);
    if (!overlap || overlap.length === 0) {
      chosenRoomId = r.id;
      break;
    }
  }

  if (!chosenRoomId) {
    throw new Error('Tidak ada kamar tersedia untuk tipe & tanggal ini. Booking OTA tidak bisa di-approve otomatis — hubungi channel untuk reject/relokasi.');
  }

  const { data: guest, error: guestErr } = await supabase
    .from('guests')
    .insert({ full_name: booking.guest_name, phone: booking.guest_phone, email: booking.guest_email, property_id: booking.property_id ?? null })
    .select()
    .single();
  if (guestErr) throw new Error(guestErr.message);

  const { data: reservation, error: resErr } = await supabase
    .from('reservations')
    .insert({
      guest_id: guest.id,
      property_id: booking.property_id ?? null,
      room_id: chosenRoomId,
      check_in_date: booking.check_in_date,
      check_out_date: booking.check_out_date,
      adults: booking.adults,
      children: booking.children,
      room_rate: booking.rate,
      occupancy_kind: 'transient',
      source: booking.ota_channels?.name ?? 'OTA',
      status: 'booked'
    })
    .select()
    .single();
  if (resErr) throw new Error(resErr.message);

  await supabase
    .from('ota_bookings')
    .update({
      status: 'approved',
      reservation_id: reservation.id,
      room_id: chosenRoomId,
      processed_at: new Date().toISOString(),
      processed_by: approvedByUserId
    })
    .eq('id', bookingId);

  return reservation;
}
