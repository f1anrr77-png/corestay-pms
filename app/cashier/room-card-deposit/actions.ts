'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

const VALID_METHODS = ['cash', 'card', 'bank_transfer', 'ewallet', 'qris'];

export async function receiveCardDeposit(formData: FormData) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const roomId = String(formData.get('room_id') || '');
  const method = String(formData.get('method') || 'cash');
  const amount = Number(formData.get('deposit_amount'));
  let guestName = String(formData.get('guest_name') || '').trim();
  const notes = String(formData.get('notes') || '').trim();

  if (!roomId) throw new Error('Pilih kamar terlebih dahulu.');
  if (!VALID_METHODS.includes(method)) throw new Error('Metode pembayaran tidak valid.');
  if (Number.isNaN(amount) || amount <= 0) throw new Error('Jumlah deposit harus lebih dari 0.');

  const { data: stay } = await supabase
    .from('reservations')
    .select('id, guests(full_name)')
    .eq('room_id', roomId)
    .eq('status', 'checked_in')
    .maybeSingle();

  if (!guestName) guestName = (stay as any)?.guests?.full_name ?? '';
  if (!guestName) throw new Error('Nama tamu wajib diisi (kamar ini tidak sedang in-house).');

  const { error } = await supabase.from('room_card_deposit').insert({
    reservation_id: stay?.id ?? null,
    room_id: roomId,
    guest_name: guestName,
    deposit_amount: amount,
    method,
    notes: notes || null,
    received_by: user?.id ?? null
  });
  if (error) throw new Error(`Gagal simpan deposit kartu: ${error.message}`);

  revalidatePath('/cashier/room-card-deposit');
}

export async function settleCardDeposit(depositId: string, newStatus: 'refunded' | 'forfeited') {
  if (!depositId) throw new Error('Deposit tidak valid.');
  if (newStatus !== 'refunded' && newStatus !== 'forfeited') throw new Error('Status tidak valid.');

  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const { error } = await supabase
    .from('room_card_deposit')
    .update({ status: newStatus, refunded_by: user?.id ?? null, refunded_at: new Date().toISOString() })
    .eq('id', depositId)
    .eq('status', 'held'); // idempotent: hanya deposit yang masih "held" bisa diselesaikan
  if (error) throw new Error(`Gagal update deposit: ${error.message}`);

  revalidatePath('/cashier/room-card-deposit');
}
