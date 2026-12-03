'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { approveOtaBookingCore } from '@/lib/otaBooking';

export async function createChannel(formData: FormData) {
  const supabase = createClient();
  const name = String(formData.get('name'));
  const code = String(formData.get('code')).toLowerCase().replace(/[^a-z0-9-]/g, '-');
  const autoApprove = formData.get('auto_approve') === 'on';

  const { error } = await supabase.from('ota_channels').insert({ name, code, auto_approve: autoApprove });
  if (error) throw new Error(`Gagal simpan channel: ${error.message}`);
  revalidatePath('/channel-manager');
}

export async function toggleAutoApprove(channelId: string, current: boolean) {
  const supabase = createClient();
  const { error } = await supabase.from('ota_channels').update({ auto_approve: !current }).eq('id', channelId);
  if (error) throw new Error(`Gagal update channel: ${error.message}`);
  revalidatePath('/channel-manager');
}

export async function approveOtaBooking(bookingId: string) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  await approveOtaBookingCore(supabase, bookingId, user?.id ?? null);
  revalidatePath('/channel-manager');
  revalidatePath('/reservations');
  revalidatePath('/room-status');
  revalidatePath('/dashboard');
}

export async function rejectOtaBooking(bookingId: string) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { error } = await supabase
    .from('ota_bookings')
    .update({ status: 'rejected', processed_at: new Date().toISOString(), processed_by: user?.id })
    .eq('id', bookingId);
  if (error) throw new Error(`Gagal reject booking: ${error.message}`);
  revalidatePath('/channel-manager');
}

// For testing/demo only — mimics what a real OTA webhook call would send, without
// needing an actual Booking.com/Agoda/Traveloka account connected yet.
export async function simulateIncomingBooking(formData: FormData) {
  const supabase = createClient();
  const channelId = String(formData.get('channel_id'));
  const roomTypeId = String(formData.get('room_type_id'));

  const { data: booking, error } = await supabase
    .from('ota_bookings')
    .insert({
      channel_id: channelId,
      external_booking_id: `SIM-${Date.now()}`,
      guest_name: String(formData.get('guest_name')),
      guest_phone: String(formData.get('guest_phone') || ''),
      room_type_id: roomTypeId,
      check_in_date: String(formData.get('check_in_date')),
      check_out_date: String(formData.get('check_out_date')),
      rate: Number(formData.get('rate') || 0),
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

  revalidatePath('/channel-manager');
}
