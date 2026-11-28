'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { approveOtaBookingCore } from '@/lib/otaBooking';

// Semua revalidatePath dipanggil dengan daftar semua sub-halaman Channel Manager
// supaya data selalu konsisten di Dashboard/Channels/Rates/Bookings/Calendar/Reports
// begitu ada perubahan — mencegah bug "data lama masih muncul" di tab lain.
function revalidateChannelManager() {
  revalidatePath('/channel-manager');
  revalidatePath('/channel-manager/channels');
  revalidatePath('/channel-manager/rates');
  revalidatePath('/channel-manager/bookings');
  revalidatePath('/channel-manager/calendar');
  revalidatePath('/channel-manager/reports');
}

export async function createChannel(formData: FormData) {
  const supabase = createClient();
  const name = String(formData.get('name') || '').trim();
  const codeRaw = String(formData.get('code') || '').trim();
  const autoApprove = formData.get('auto_approve') === 'on';

  if (!name) throw new Error('Nama channel wajib diisi.');
  if (!codeRaw) throw new Error('Kode channel wajib diisi.');

  const code = codeRaw.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  if (!code) throw new Error('Kode channel tidak valid — gunakan huruf, angka, atau tanda "-".');

  const { error } = await supabase.from('ota_channels').insert({ name, code, auto_approve: autoApprove });
  if (error) {
    // 23505 = unique_violation (kode channel sudah dipakai) — pesan yang jelas, bukan error mentah dari Postgres.
    if ((error as any).code === '23505') throw new Error(`Kode channel "${code}" sudah dipakai channel lain. Pakai kode lain.`);
    throw new Error(`Gagal simpan channel: ${error.message}`);
  }
  revalidateChannelManager();
}

export async function toggleAutoApprove(channelId: string, current: boolean) {
  const supabase = createClient();
  const { error } = await supabase.from('ota_channels').update({ auto_approve: !current }).eq('id', channelId);
  if (error) throw new Error(`Gagal update channel: ${error.message}`);
  revalidateChannelManager();
}

export async function toggleChannelActive(channelId: string, current: boolean) {
  const supabase = createClient();
  const { error } = await supabase.from('ota_channels').update({ is_active: !current }).eq('id', channelId);
  if (error) throw new Error(`Gagal update status channel: ${error.message}`);
  revalidateChannelManager();
}

// RATES & AVAILABILITY (ARI) — simpan rate + allotment + buka/tutup jual untuk
// satu channel sekaligus (satu baris per tipe kamar). Divalidasi per baris supaya
// satu input salah tidak menggagalkan seluruh penyimpanan tanpa keterangan jelas.
export async function saveChannelRates(channelId: string, formData: FormData) {
  const supabase = createClient();
  if (!channelId) throw new Error('Channel tidak valid.');

  const roomTypeIds = String(formData.get('room_type_ids') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (roomTypeIds.length === 0) throw new Error('Tidak ada tipe kamar untuk disimpan.');

  const rows: { channel_id: string; room_type_id: string; rate: number; allotment: number; is_open: boolean; updated_at: string }[] = [];

  for (const roomTypeId of roomTypeIds) {
    const rateRaw = formData.get(`rate_${roomTypeId}`);
    const allotmentRaw = formData.get(`allotment_${roomTypeId}`);
    const roomTypeName = String(formData.get(`name_${roomTypeId}`) || 'tipe kamar');

    const rate = Number(rateRaw);
    const allotment = Number(allotmentRaw);

    if (rateRaw === null || rateRaw === '' || Number.isNaN(rate) || rate < 0) {
      throw new Error(`Rate untuk "${roomTypeName}" tidak valid. Isi dengan angka ≥ 0.`);
    }
    if (allotmentRaw === null || allotmentRaw === '' || Number.isNaN(allotment) || allotment < 0 || !Number.isInteger(allotment)) {
      throw new Error(`Allotment untuk "${roomTypeName}" tidak valid. Isi dengan bilangan bulat ≥ 0.`);
    }

    rows.push({
      channel_id: channelId,
      room_type_id: roomTypeId,
      rate,
      allotment,
      is_open: formData.get(`open_${roomTypeId}`) === 'on',
      updated_at: new Date().toISOString()
    });
  }

  const { error } = await supabase.from('ota_channel_rates').upsert(rows, { onConflict: 'channel_id,room_type_id' });
  if (error) throw new Error(`Gagal simpan rate & availability: ${error.message}`);
  revalidateChannelManager();
}

export async function approveOtaBooking(bookingId: string) {
  if (!bookingId) throw new Error('Booking tidak valid.');
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  await approveOtaBookingCore(supabase, bookingId, user?.id ?? null);
  revalidateChannelManager();
  revalidatePath('/reservations');
  revalidatePath('/room-status');
  revalidatePath('/dashboard');
}

export async function rejectOtaBooking(bookingId: string) {
  if (!bookingId) throw new Error('Booking tidak valid.');
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { error } = await supabase
    .from('ota_bookings')
    .update({ status: 'rejected', processed_at: new Date().toISOString(), processed_by: user?.id })
    .eq('id', bookingId)
    .eq('status', 'pending'); // jaga-jaga: cegah reject dobel kalau tombol ke-klik 2x (race condition)
  if (error) throw new Error(`Gagal reject booking: ${error.message}`);
  revalidateChannelManager();
}

// For testing/demo only — mimics what a real OTA webhook call would send, without
// needing an actual Booking.com/Agoda/Traveloka account connected yet.
export async function simulateIncomingBooking(formData: FormData) {
  const supabase = createClient();
  const channelId = String(formData.get('channel_id') || '');
  const roomTypeId = String(formData.get('room_type_id') || '');
  const guestName = String(formData.get('guest_name') || '').trim();
  const checkIn = String(formData.get('check_in_date') || '');
  const checkOut = String(formData.get('check_out_date') || '');
  const rate = Number(formData.get('rate') || 0);

  if (!channelId) throw new Error('Pilih channel terlebih dahulu.');
  if (!roomTypeId) throw new Error('Pilih tipe kamar terlebih dahulu.');
  if (!guestName) throw new Error('Nama tamu wajib diisi.');
  if (!checkIn || !checkOut) throw new Error('Tanggal check-in & check-out wajib diisi.');
  if (checkOut <= checkIn) throw new Error('Tanggal check-out harus setelah tanggal check-in.');
  if (Number.isNaN(rate) || rate < 0) throw new Error('Rate tidak valid.');

  const { data: booking, error } = await supabase
    .from('ota_bookings')
    .insert({
      channel_id: channelId,
      external_booking_id: `SIM-${Date.now()}`,
      guest_name: guestName,
      guest_phone: String(formData.get('guest_phone') || ''),
      room_type_id: roomTypeId,
      check_in_date: checkIn,
      check_out_date: checkOut,
      rate,
      adults: Number(formData.get('adults') || 1),
      status: 'pending',
      raw_payload: { source: 'simulasi manual untuk testing' }
    })
    .select()
    .single();
  if (error) throw new Error(`Gagal simulasikan booking: ${error.message}`);

  const { data: channel } = await supabase.from('ota_channels').select('auto_approve').eq('id', channelId).single();
  if (channel?.auto_approve && booking) {
    const { data: { user } } = await supabase.auth.getUser();
    try {
      await approveOtaBookingCore(supabase, booking.id, user?.id ?? null);
    } catch {
      // leave as pending if no room available — staff will see the warning in the list
    }
  }

  revalidateChannelManager();
}
