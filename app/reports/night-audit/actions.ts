'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { postNightAuditRevenueToGL } from '@/lib/glPosting';
import { computeRoomChargeBreakdown } from '@/lib/roomCharge';

export async function saveNightAuditStats(date: string, formData: FormData) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const fields = [
    'available_room','rooms_occupied','complimentary_rooms','day_use_room',
    'double_occ_trans','double_occ_comp','guest_trans','guest_comp',
    'day_use_guest','house_use','rooms_sold','food_covers'
  ];

  const payload: Record<string, number> = {};
  for (const f of fields) payload[f] = Number(formData.get(f) || 0);

  const { error } = await supabase.from('night_audit_stats').upsert(
    { stat_date: date, ...payload, closed_by: user?.id, closed_at: new Date().toISOString() },
    { onConflict: 'stat_date' }
  );
  if (error) throw new Error(`Gagal simpan statistik harian: ${error.message}`);

  revalidatePath('/reports/night-audit');
}

export async function postRoomRevenueForDate(date: string) {
  const supabase = createClient();

  const { data: roomRevAccount } = await supabase
    .from('revenue_accounts')
    .select('id')
    .eq('code', 'ROOM_REV')
    .single();

  if (!roomRevAccount) return;

  // Reservations that are in-house covering this date
  const { data: reservations } = await supabase
    .from('reservations')
    .select('id, room_id, room_rate')
    .eq('status', 'checked_in')
    .lte('check_in_date', date)
    .gt('check_out_date', date);

  for (const r of reservations ?? []) {
    const { data: existing } = await supabase
      .from('folio_items')
      .select('id')
      .eq('reservation_id', r.id)
      .eq('revenue_account_id', roomRevAccount.id)
      .eq('transaction_date', date)
      .maybeSingle();

    if (!existing) {
      // PERBAIKAN: sebelumnya service_amount & tax_amount selalu 0. Sekarang
      // dihitung dari Service%/Tax% Room Type-nya (lihat lib/roomCharge.ts).
      const breakdown = await computeRoomChargeBreakdown(supabase, r.room_id, Number(r.room_rate));
      await supabase.from('folio_items').insert({
        reservation_id: r.id,
        revenue_account_id: roomRevAccount.id,
        transaction_date: date,
        description: 'Room charge (auto night audit)',
        qty: 1,
        amount: breakdown.amount,
        service_amount: breakdown.service_amount,
        tax_amount: breakdown.tax_amount
      });
    }
  }

  revalidatePath('/reports/night-audit');
}

// Ini pemicu utama yang diminta: "setelah closing Night Audit, data otomatis masuk
// ke General Ledger" — men-summary seluruh revenue transaksi_date=date jadi 1 jurnal
// (Debit Guest Ledger/AR, Kredit tiap akun Revenue), aman dijalankan ulang (idempotent).
export async function closeNightAuditToGL(date: string) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const result = await postNightAuditRevenueToGL(supabase, date, user?.id ?? null);

  await supabase
    .from('night_audit_stats')
    .update({ gl_posted: true, gl_posted_at: new Date().toISOString() })
    .eq('stat_date', date);

  revalidatePath('/reports/night-audit');
  revalidatePath('/gl');
  revalidatePath('/gl/laba-rugi');
  revalidatePath('/gl/neraca');

  return result;
}
