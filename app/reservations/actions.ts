'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { computeRoomChargeBreakdown } from '@/lib/roomCharge';
import { AUTH_ENABLED } from '@/lib/devConfig';

export async function createReservation(formData: FormData) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const guestName = String(formData.get('guest_name') || '').trim();
  const phone = String(formData.get('phone') || '');
  const roomId = String(formData.get('room_id') || '');
  const checkIn = String(formData.get('check_in_date') || '');
  const checkOut = String(formData.get('check_out_date') || '');
  const adults = Number(formData.get('adults') || 1);
  const children = Number(formData.get('children') || 0);
  const roomRate = Number(formData.get('room_rate') || 0);
  const occupancyKind = String(formData.get('occupancy_kind') || 'transient');
  const source = String(formData.get('source') || '');

  // VALIDASI SERVER-SIDE — jangan cuma andalkan atribut HTML `required`/`min`
  // di form, karena bisa dilewati (submit via devtools, API langsung, dll).
  if (!guestName) throw new Error('Nama tamu wajib diisi.');
  if (!roomId) throw new Error('Kamar wajib dipilih.');
  if (!checkIn || !checkOut || isNaN(Date.parse(checkIn)) || isNaN(Date.parse(checkOut))) {
    throw new Error('Tanggal check-in / check-out tidak valid.');
  }
  if (new Date(checkOut) <= new Date(checkIn)) {
    throw new Error('Tanggal check-out harus setelah tanggal check-in.');
  }
  if (roomRate < 0) throw new Error('Room rate tidak boleh negatif.');
  if (adults < 1) throw new Error('Jumlah tamu dewasa minimal 1.');
  if (children < 0) throw new Error('Jumlah anak tidak boleh negatif.');

  // Guard against double-booking: reject if this room already has an active
  // reservation (booked or checked_in) whose date range overlaps the requested dates.
  // Ini pengecekan CEPAT untuk pesan error yang ramah; penjamin sesungguhnya
  // (anti race-condition, atomik) ada di database lewat EXCLUDE constraint
  // `no_overlapping_bookings` — lihat supabase/migration_data_integrity.sql.
  const { data: overlapping } = await supabase
    .from('reservations')
    .select('id')
    .eq('room_id', roomId)
    .in('status', ['booked', 'checked_in'])
    .lt('check_in_date', checkOut)
    .gt('check_out_date', checkIn)
    .limit(1);

  if (overlapping && overlapping.length > 0) {
    throw new Error('Kamar ini sudah dibooking oleh tamu lain untuk tanggal yang tumpang tindih. Pilih kamar atau tanggal lain.');
  }

  const { data: guest, error: guestErr } = await supabase
    .from('guests')
    .insert({ full_name: guestName, phone })
    .select()
    .single();

  if (guestErr) throw new Error(guestErr.message);

  const { error: resErr } = await supabase.from('reservations').insert({
    guest_id: guest.id,
    room_id: roomId,
    check_in_date: checkIn,
    check_out_date: checkOut,
    adults,
    children,
    room_rate: roomRate,
    occupancy_kind: occupancyKind,
    source,
    status: 'booked',
    created_by: user?.id
  });

  if (resErr) {
    // Rollback: jangan tinggalkan data tamu "yatim" tanpa reservasi kalau
    // insert reservasi gagal (misal race condition kena EXCLUDE constraint
    // di atas, meski sudah lolos pre-check di aplikasi).
    await supabase.from('guests').delete().eq('id', guest.id);

    if (resErr.code === '23P01') {
      throw new Error('Kamar ini baru saja dibooking staff lain untuk tanggal yang sama. Silakan pilih kamar atau tanggal lain.');
    }
    throw new Error(resErr.message);
  }

  revalidatePath('/reservations');
}

// NOTE: this instant version is kept only for internal/system use (e.g. OTA auto-approve
// flows where the guest isn't physically present yet). Front-desk staff should use
// completeCheckIn() below, which enforces filling the guest registration card first —
// standard hotel SOP requires ID verification at the moment of physical check-in.
export async function checkInReservation(reservationId: string, roomId: string) {
  const supabase = createClient();
  await supabase
    .from('reservations')
    .update({ status: 'checked_in', actual_check_in: new Date().toISOString() })
    .eq('id', reservationId);

  await supabase.from('rooms').update({ status: 'occupied' }).eq('id', roomId);

  revalidatePath('/reservations');
  revalidatePath('/housekeeping');
}

// Standard hotel SOP check-in: completes the Guest Registration Card (ID type/number,
// nationality, address, email) at the moment the guest physically arrives, then checks
// them in. This is what Front Office staff should use — not the instant version above.
export async function completeCheckIn(reservationId: string, roomId: string, guestId: string, formData: FormData) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const actor = user?.id;
  const idType = String(formData.get('id_type') || '').trim();
  const idNumber = String(formData.get('id_number') || '').trim();
  if (!idType || !idNumber) throw new Error('Jenis dan Nomor Identitas wajib diisi sebelum check-in.');
  if (!actor && AUTH_ENABLED) throw new Error('Sesi login tidak valid. Silakan login ulang.');

  const guest = {
    id_type: idType, id_number: idNumber,
    nationality: String(formData.get('nationality') || 'Indonesia').trim(),
    address: String(formData.get('address') || '').trim(), email: String(formData.get('email') || '').trim(),
    phone: String(formData.get('phone') || '').trim(), profession: String(formData.get('profession') || '').trim(),
    city_country: String(formData.get('city_country') || '').trim(), birth_date: String(formData.get('birth_date') || '').trim()
  };
  const reservation = {
    purpose_of_visit: String(formData.get('purpose_of_visit') || 'Leisure'), company: String(formData.get('company') || '').trim(),
    ci_type: String(formData.get('ci_type') || 'Domestic'), cash_transaction: formData.get('cash_transaction') === 'on',
    extra_bed: Math.max(0, Number(formData.get('extra_bed') || 0)), extra_bed_charge: Math.max(0, Number(formData.get('extra_bed_charge') || 0)),
    breakfast_included: formData.get('breakfast_included') === 'on', discount_percent: Math.min(100, Math.max(0, Number(formData.get('discount_percent') || 0))),
    remarks: String(formData.get('remarks') || '').trim(), charge_type: String(formData.get('charge_type') || 'Personal Account'),
    booking_code_type: String(formData.get('booking_code_type') || 'Walk In')
  };

  if (AUTH_ENABLED) {
    const { error } = await supabase.rpc('pms_checkin', { p_reservation_id: reservationId, p_room_id: roomId, p_guest_id: guestId, p_guest: guest, p_reservation: reservation, p_actor: actor });
    if (error) throw new Error(`Check-in gagal: ${error.message}`);
  } else {
    const { error: guestErr } = await supabase.from('guests').update(guest).eq('id', guestId);
    if (guestErr) throw new Error(`Gagal simpan data tamu: ${guestErr.message}`);
    const { error: resErr } = await supabase.from('reservations').update({ ...reservation, status: 'checked_in', actual_check_in: new Date().toISOString(), checked_in_by: actor }).eq('id', reservationId);
    if (resErr) throw new Error(`Gagal update status reservasi: ${resErr.message}`);
    const { error: roomErr } = await supabase.from('rooms').update({ status: 'occupied' }).eq('id', roomId);
    if (roomErr) throw new Error(`Gagal update status kamar: ${roomErr.message}`);
  }

  revalidatePath('/reservations'); revalidatePath('/housekeeping'); revalidatePath('/room-status'); revalidatePath('/dashboard');
}

export async function ensureRoomChargesPosted(reservationId: string) {
  const supabase = createClient();

  const { data: reservation } = await supabase
    .from('reservations')
    .select('check_in_date, room_rate, room_id')
    .eq('id', reservationId)
    .single();
  if (!reservation) return;

  const { data: roomRevAccount } = await supabase
    .from('revenue_accounts')
    .select('id')
    .eq('code', 'ROOM_REV')
    .single();
  if (!roomRevAccount) return;

  // Post any night from check-in up through yesterday that hasn't been charged yet
  // (covers cases where the nightly "Posting Room Revenue" step was skipped before checkout).
  const today = new Date().toISOString().slice(0, 10);
  let cursor = new Date(reservation.check_in_date + 'T00:00:00');
  const todayDate = new Date(today + 'T00:00:00');

  while (cursor < todayDate) {
    const dateStr = cursor.toISOString().slice(0, 10);
    const { data: existing } = await supabase
      .from('folio_items')
      .select('id')
      .eq('reservation_id', reservationId)
      .eq('revenue_account_id', roomRevAccount.id)
      .eq('transaction_date', dateStr)
      .maybeSingle();

    if (!existing) {
      // PERBAIKAN: sebelumnya service_amount & tax_amount selalu 0 di sini juga.
      const breakdown = await computeRoomChargeBreakdown(supabase, reservation.room_id, Number(reservation.room_rate));
      await supabase.from('folio_items').insert({
        reservation_id: reservationId,
        revenue_account_id: roomRevAccount.id,
        transaction_date: dateStr,
        description: 'Room charge (auto backfill at checkout)',
        qty: 1,
        amount: breakdown.amount,
        service_amount: breakdown.service_amount,
        tax_amount: breakdown.tax_amount,
        source_ref: `ROOM-${reservationId}-${dateStr}`
      });
    }
    cursor.setDate(cursor.getDate() + 1);
  }
}

export async function getReservationBalance(reservationId: string) {
  const supabase = createClient();
  const { data: charges } = await supabase
    .from('folio_items')
    .select('amount, service_amount, tax_amount')
    .eq('reservation_id', reservationId);
  const { data: payments } = await supabase
    .from('payments')
    .select('amount')
    .eq('reservation_id', reservationId);

  const totalCharges = (charges ?? []).reduce((s, c) => s + Number(c.amount) + Number(c.service_amount) + Number(c.tax_amount), 0);
  const totalPaid = (payments ?? []).reduce((s, p) => s + Number(p.amount), 0);
  return totalCharges - totalPaid;
}

// Versi cepat untuk daftar banyak tamu sekaligus (Front Desk, Reservasi) — 2 query
// total untuk SEMUA reservasi, bukan 2 query PER reservasi (memperbaiki N+1 yang
// bikin halaman lambat saat tamu in-house banyak).
export async function getReservationBalancesBulk(reservationIds: string[]) {
  const supabase = createClient();
  if (reservationIds.length === 0) return {} as Record<string, number>;

  const [{ data: charges }, { data: payments }] = await Promise.all([
    supabase.from('folio_items').select('reservation_id, amount, service_amount, tax_amount').in('reservation_id', reservationIds),
    supabase.from('payments').select('reservation_id, amount').in('reservation_id', reservationIds)
  ]);

  const balances: Record<string, number> = {};
  for (const id of reservationIds) balances[id] = 0;
  for (const c of charges ?? []) {
    if (c.reservation_id) balances[c.reservation_id] = (balances[c.reservation_id] ?? 0) + Number(c.amount) + Number(c.service_amount) + Number(c.tax_amount);
  }
  for (const p of payments ?? []) {
    if (p.reservation_id) balances[p.reservation_id] = (balances[p.reservation_id] ?? 0) - Number(p.amount);
  }
  return balances;
}

// BUG DITEMUKAN SAAT AUDIT: reservasi berstatus "booked" sebelumnya tidak
// punya jalan untuk dibatalkan atau ditandai No Show sama sekali di UI —
// padahal status `cancelled`/`no_show` sudah ada di enum & ditampilkan di
// daftar reservasi. Standar PMS hotel wajib punya ini (Cancellation List &
// No Show List di menu Reception tidak akan pernah ada isinya tanpa aksi ini).
export async function cancelReservation(reservationId: string, formData: FormData) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const reason = String(formData.get('reason') || '').trim();
  if (!reason) throw new Error('Alasan pembatalan wajib diisi.');

  const { data: reservation } = await supabase.from('reservations').select('status').eq('id', reservationId).single();
  if (!reservation) throw new Error('Reservasi tidak ditemukan.');
  if (reservation.status !== 'booked') {
    throw new Error('Hanya reservasi berstatus Booked yang bisa dibatalkan. Tamu yang sudah check-in harus di-checkout, bukan dibatalkan.');
  }

  const { error } = await supabase
    .from('reservations')
    .update({
      status: 'cancelled',
      remarks: `[DIBATALKAN — ${reason}] ${await currentRemarks(supabase, reservationId)}`.trim(),
      cancelled_by: user?.id,
      cancelled_at: new Date().toISOString()
    })
    .eq('id', reservationId);
  if (error) throw new Error(`Gagal membatalkan reservasi: ${error.message}`);

  revalidatePath('/reservations');
  revalidatePath('/reports/cancellations');
  revalidatePath('/room-status');
}

export async function markNoShow(reservationId: string, formData: FormData) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const reason = String(formData.get('reason') || '').trim();
  if (!reason) throw new Error('Keterangan No Show wajib diisi.');

  const { data: reservation } = await supabase.from('reservations').select('status, check_in_date').eq('id', reservationId).single();
  if (!reservation) throw new Error('Reservasi tidak ditemukan.');
  if (reservation.status !== 'booked') {
    throw new Error('Hanya reservasi berstatus Booked yang bisa ditandai No Show.');
  }
  const today = new Date().toISOString().slice(0, 10);
  if (reservation.check_in_date > today) {
    throw new Error('Tidak bisa tandai No Show sebelum tanggal check-in tiba.');
  }

  const { error } = await supabase
    .from('reservations')
    .update({
      status: 'no_show',
      remarks: `[NO SHOW — ${reason}] ${await currentRemarks(supabase, reservationId)}`.trim(),
      cancelled_by: user?.id,
      cancelled_at: new Date().toISOString()
    })
    .eq('id', reservationId);
  if (error) throw new Error(`Gagal menandai No Show: ${error.message}`);

  revalidatePath('/reservations');
  revalidatePath('/reports/no-show');
  revalidatePath('/room-status');
}

async function currentRemarks(supabase: any, reservationId: string) {
  const { data } = await supabase.from('reservations').select('remarks').eq('id', reservationId).single();
  return data?.remarks ?? '';
}

export async function checkOutReservation(reservationId: string, roomId: string) {
  const supabase = createClient();
  await ensureRoomChargesPosted(reservationId);
  const balance = await getReservationBalance(reservationId);
  if (balance > 0) throw new Error(`Tidak bisa check-out: masih ada tagihan belum lunas Rp ${Math.round(balance).toLocaleString('id-ID')}. Selesaikan pembayaran atau pindahkan ke City Ledger.`);
  const { data: { user } } = await supabase.auth.getUser();
  if (AUTH_ENABLED) {
    if (!user?.id) throw new Error('Sesi login tidak valid.');
    const { error } = await supabase.rpc('pms_checkout', { p_reservation_id: reservationId, p_room_id: roomId, p_actor: user.id });
    if (error) throw new Error(`Check-out gagal: ${error.message}`);
  } else {
    const { error: resErr } = await supabase.from('reservations').update({ status: 'checked_out', actual_check_out: new Date().toISOString() }).eq('id', reservationId);
    if (resErr) throw new Error(`Gagal update status check-out: ${resErr.message}`);
    const { data: room } = await supabase.from('rooms').select('status').eq('id', roomId).single();
    await supabase.from('housekeeping_log').insert({ room_id: roomId, old_status: room?.status, new_status: 'vacant_dirty' });
    const { error: roomErr } = await supabase.from('rooms').update({ status: 'vacant_dirty' }).eq('id', roomId);
    if (roomErr) throw new Error(`Gagal update status kamar: ${roomErr.message}`);
  }
  revalidatePath('/reservations'); revalidatePath('/housekeeping'); revalidatePath('/room-status'); revalidatePath('/dashboard');
}

export async function checkOutToCityLedger(reservationId: string, roomId: string, formData: FormData) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.id && AUTH_ENABLED) throw new Error('Sesi login tidak valid.');
  const arAccountId = String(formData.get('ar_account_id') || '');
  if (!arAccountId) throw new Error('Akun City Ledger wajib dipilih.');

  if (AUTH_ENABLED) {
    const { error } = await supabase.rpc('pms_checkout_to_ar', {
      p_reservation_id: reservationId,
      p_room_id: roomId,
      p_ar_account_id: arAccountId,
      p_actor: user!.id
    });
    if (error) throw new Error(`Check-out City Ledger gagal: ${error.message}`);
  } else {
    // Development-only fallback; production always uses the atomic RPC above.
    await ensureRoomChargesPosted(reservationId);
    const balance = await getReservationBalance(reservationId);
    if (balance <= 0) throw new Error('Tidak ada saldo yang perlu dipindahkan ke City Ledger.');
    const { error: arErr } = await supabase.from('ar_invoices').insert({
      ar_account_id: arAccountId,
      reservation_id: reservationId,
      invoice_no: `CL-${Date.now()}`,
      invoice_date: new Date().toISOString().slice(0, 10),
      amount: balance,
      notes: 'Transfer City Ledger saat check-out',
      created_by: user?.id,
      approval_status: 'pending',
      source: 'city_ledger_checkout'
    });
    if (arErr) throw new Error(`Gagal buat invoice City Ledger: ${arErr.message}`);
    const { error: resErr } = await supabase.from('reservations').update({ status: 'checked_out', actual_check_out: new Date().toISOString() }).eq('id', reservationId);
    if (resErr) throw new Error(`Gagal update status check-out: ${resErr.message}`);
    const { data: room } = await supabase.from('rooms').select('status').eq('id', roomId).single();
    const { error: logErr } = await supabase.from('housekeeping_log').insert({ room_id: roomId, old_status: room?.status, new_status: 'vacant_dirty' });
    if (logErr) throw new Error(`Gagal mencatat housekeeping: ${logErr.message}`);
    const { error: roomErr } = await supabase.from('rooms').update({ status: 'vacant_dirty' }).eq('id', roomId);
    if (roomErr) throw new Error(`Gagal update status kamar: ${roomErr.message}`);
  }

  revalidatePath('/reservations');
  revalidatePath('/housekeeping');
  revalidatePath('/ar');
  revalidatePath('/ar/approval');
}
