'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';

export async function logKeyCard(formData: FormData) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const reservationId = String(formData.get('reservation_id') || '');
  const roomId = String(formData.get('room_id') || '');
  const action = String(formData.get('action') || '');

  if (!reservationId || !roomId) throw new Error('Reservasi/kamar wajib dipilih.');
  if (!['issued', 'returned', 'lost', 'reissued'].includes(action)) throw new Error('Aksi tidak valid.');

  const { error } = await supabase.from('keycard_logs').insert({
    reservation_id: reservationId,
    room_id: roomId,
    card_number: String(formData.get('card_number') || '') || null,
    action,
    logged_by: user?.id,
    notes: String(formData.get('notes') || '') || null
  });
  if (error) throw new Error(`Gagal catat KeyCard: ${error.message}`);
  revalidatePath('/reports/keycard-log');
}

export async function collectKeyDeposit(formData: FormData) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const reservationId = String(formData.get('reservation_id') || '');
  const amount = Number(formData.get('amount') || 0);

  if (!reservationId) throw new Error('Reservasi wajib dipilih.');
  if (amount <= 0) throw new Error('Nominal deposit harus lebih dari 0.');

  const { error } = await supabase.from('key_deposits').insert({
    reservation_id: reservationId,
    amount,
    method: String(formData.get('method') || 'cash'),
    collected_by: user?.id,
    notes: String(formData.get('notes') || '') || null
  });
  if (error) throw new Error(`Gagal catat deposit kunci: ${error.message}`);
  revalidatePath('/reports/room-card-deposit');
}

export async function returnKeyDeposit(depositId: string) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const { data: deposit } = await supabase.from('key_deposits').select('returned_at').eq('id', depositId).single();
  if (deposit?.returned_at) throw new Error('Deposit ini sudah dikembalikan sebelumnya.');

  const { error } = await supabase
    .from('key_deposits')
    .update({ returned_by: user?.id, returned_at: new Date().toISOString() })
    .eq('id', depositId);
  if (error) throw new Error(`Gagal proses pengembalian deposit: ${error.message}`);
  revalidatePath('/reports/room-card-deposit');
}
