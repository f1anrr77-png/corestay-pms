'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';

function num(formData: FormData, key: string, fallback = 0) {
  const v = formData.get(key);
  return v && String(v).length ? Number(v) : fallback;
}

function buildRoomTypePayload(formData: FormData) {
  // "Double" dipakai sebagai rate default/weekday-weekend utama (base_rate/
  // weekend_rate) supaya kompatibel dengan halaman lain (booking baru,
  // tampilan ringkas di billing) yang masih membaca base_rate/weekend_rate.
  const doubleWeekday = num(formData, 'double_rate_weekday');
  const doubleWeekend = num(formData, 'double_rate_weekend', doubleWeekday);

  return {
    name: String(formData.get('name')),
    rate_code: String(formData.get('rate_code') || ''),
    description: String(formData.get('description') || ''),
    breakfast_charge: num(formData, 'breakfast_charge'),
    service_percent: num(formData, 'service_percent', 10),
    tax_percent: num(formData, 'tax_percent', 11),
    single_rate_weekday: num(formData, 'single_rate_weekday'),
    single_rate_weekend: num(formData, 'single_rate_weekend'),
    double_rate_weekday: doubleWeekday,
    double_rate_weekend: doubleWeekend,
    twin_rate_weekday: num(formData, 'twin_rate_weekday'),
    twin_rate_weekend: num(formData, 'twin_rate_weekend'),
    triple_rate_weekday: num(formData, 'triple_rate_weekday'),
    triple_rate_weekend: num(formData, 'triple_rate_weekend'),
    // base_rate/weekend_rate lama tetap diisi (mirror dari Double) supaya
    // halaman yang belum diupdate tetap dapat rate yang benar.
    base_rate: doubleWeekday,
    weekend_rate: doubleWeekend
  };
}

export async function createRoomType(formData: FormData) {
  const supabase = createClient();
  const { error } = await supabase.from('room_types').insert(buildRoomTypePayload(formData));
  if (error) throw new Error(`Gagal simpan tipe kamar: ${error.message}`);
  revalidatePath('/rooms');
}

export async function updateRoomType(roomTypeId: string, formData: FormData) {
  const supabase = createClient();
  const { error } = await supabase.from('room_types').update(buildRoomTypePayload(formData)).eq('id', roomTypeId);
  if (error) throw new Error(`Gagal update tipe kamar: ${error.message}`);
  revalidatePath('/rooms');
}

export async function deleteRoomType(roomTypeId: string) {
  const supabase = createClient();
  // Cegah hapus tipe kamar yang masih dipakai kamar aktif — sesuai standar
  // integritas data hotel (kalau dihapus paksa, riwayat reservasi lama jadi rusak).
  const { count } = await supabase
    .from('rooms')
    .select('id', { count: 'exact', head: true })
    .eq('room_type_id', roomTypeId);
  if (count && count > 0) {
    throw new Error(`Tidak bisa hapus: masih ada ${count} kamar yang pakai tipe ini. Pindahkan kamarnya dulu.`);
  }
  const { error } = await supabase.from('room_types').delete().eq('id', roomTypeId);
  if (error) throw new Error(`Gagal hapus tipe kamar: ${error.message}`);
  revalidatePath('/rooms');
}

export async function createRoom(formData: FormData) {
  const supabase = createClient();
  const { error } = await supabase.from('rooms').insert({
    room_number: String(formData.get('room_number')),
    room_type_id: String(formData.get('room_type_id')),
    floor: String(formData.get('floor') || ''),
    status: 'vacant_clean'
  });
  if (error) throw new Error(`Gagal simpan kamar: ${error.message}`);
  revalidatePath('/rooms');
}

// --- SPECIAL RATE (tab "Special Rate" di referensi) ------------------------
// Rate khusus per perusahaan/travel agent, terpisah dari Walkin & Publish Rate.

export async function createSpecialRate(formData: FormData) {
  const supabase = createClient();
  const arAccountId = String(formData.get('ar_account_id') || '');
  const { error } = await supabase.from('special_rates').insert({
    room_type_id: String(formData.get('room_type_id')),
    rate_name: String(formData.get('rate_name')),
    ar_account_id: arAccountId || null,
    rate_weekday: num(formData, 'rate_weekday'),
    rate_weekend: num(formData, 'rate_weekend'),
    service_percent: num(formData, 'service_percent', 10),
    tax_percent: num(formData, 'tax_percent', 11),
    valid_from: formData.get('valid_from') ? String(formData.get('valid_from')) : null,
    valid_until: formData.get('valid_until') ? String(formData.get('valid_until')) : null
  });
  if (error) throw new Error(`Gagal simpan special rate: ${error.message}`);
  revalidatePath('/rooms');
}

export async function deleteSpecialRate(specialRateId: string) {
  const supabase = createClient();
  const { error } = await supabase.from('special_rates').delete().eq('id', specialRateId);
  if (error) throw new Error(`Gagal hapus special rate: ${error.message}`);
  revalidatePath('/rooms');
}
