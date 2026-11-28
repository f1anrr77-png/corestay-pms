'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

const VALID_ACTIONS = ['issued', 'reissued', 'deactivated', 'returned', 'lost'];

export async function addKeycardLog(formData: FormData) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const roomId = String(formData.get('room_id') || '');
  const action = String(formData.get('action') || '');
  const cardNumber = String(formData.get('card_number') || '').trim();
  const notes = String(formData.get('notes') || '').trim();

  if (!roomId) throw new Error('Pilih kamar terlebih dahulu.');
  if (!VALID_ACTIONS.includes(action)) throw new Error('Aksi keycard tidak valid.');

  // Otomatis isi reservasi & nama tamu bila kamar sedang in-house
  const { data: stay } = await supabase
    .from('reservations')
    .select('id, guests(full_name)')
    .eq('room_id', roomId)
    .eq('status', 'checked_in')
    .maybeSingle();

  const { error } = await supabase.from('keycard_log').insert({
    room_id: roomId,
    reservation_id: stay?.id ?? null,
    guest_name: (stay as any)?.guests?.full_name ?? null,
    action,
    card_number: cardNumber || null,
    notes: notes || null,
    logged_by: user?.id ?? null
  });
  if (error) throw new Error(`Gagal simpan log keycard: ${error.message}`);

  revalidatePath('/cashier/keycard-log');
}
