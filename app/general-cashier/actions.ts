'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';

export async function recordHandover(formData: FormData) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const { error } = await supabase.from('general_cashier_log').insert({
    shift_id: String(formData.get('shift_id')),
    amount_received: Number(formData.get('amount_received') || 0),
    received_by: user?.id,
    notes: String(formData.get('notes') || '')
  });
  if (error) throw new Error(`Gagal simpan setoran: ${error.message}`);

  revalidatePath('/general-cashier');
}
