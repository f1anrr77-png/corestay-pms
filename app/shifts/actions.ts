'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { postPaymentToGL } from '@/lib/glPosting';

export async function openShift(formData: FormData) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const { error } = await supabase.from('shifts').insert({
    shift_name: String(formData.get('shift_name')),
    cashier_id: user?.id,
    opening_cash: Number(formData.get('opening_cash') || 0),
    status: 'open'
  });
  if (error) throw new Error(`Gagal buka shift: ${error.message}`);

  revalidatePath('/shifts');
}

export async function closeShift(shiftId: string, formData: FormData) {
  const supabase = createClient();

  const { error } = await supabase
    .from('shifts')
    .update({
      status: 'closed',
      closing_cash: Number(formData.get('closing_cash') || 0),
      closed_at: new Date().toISOString(),
      notes: String(formData.get('notes') || '')
    })
    .eq('id', shiftId);
  if (error) throw new Error(`Gagal tutup shift: ${error.message}`);

  revalidatePath('/shifts');
  revalidatePath('/reports/shift-closing');
}

export async function recordPayment(formData: FormData) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const amount = Number(formData.get('amount') || 0);
  const method = String(formData.get('method'));
  const shiftId = String(formData.get('shift_id') || '');
  const today = new Date().toISOString().slice(0, 10);

  if (amount <= 0) throw new Error('Nominal pembayaran harus lebih dari 0.');
  if (!shiftId) throw new Error('Shift wajib dipilih sebelum mencatat pembayaran.');

  const { data: payment, error } = await supabase.from('payments').insert({
    reservation_id: String(formData.get('reservation_id')) || null,
    shift_id: shiftId,
    amount,
    method,
    received_by: user?.id,
    notes: String(formData.get('notes') || '')
  });
  if (error || !payment) throw new Error(`Gagal simpan pembayaran: ${error?.message ?? 'data pembayaran tidak tersedia'}`);

  await postPaymentToGL(supabase, {
    amount,
    method,
    date: today,
    description: `Pembayaran tamu (${method})`,
    postedBy: user?.id ?? null,
    sourceRef: `PAY-${payment.id}`
  });

  revalidatePath('/shifts');
  revalidatePath('/billing/[reservationId]', 'page');
  revalidatePath('/reservations');
  revalidatePath('/gl');
}
