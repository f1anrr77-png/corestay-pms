'use server';

import { isFullAccess } from '@/lib/access';

import { createClient, getProfile } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';

export async function updateRoomStatus(roomId: string, oldStatus: string, newStatus: string) {
  const profile = await getProfile();

  // Only Housekeeping staff (or Admin, for oversight) may change room status.
  // Front Office, F&B, and Finance can view the board but not edit it — matches
  // standard hotel SOP where cleanliness status is owned by Housekeeping.
  if (!profile || (profile.role !== 'housekeeping' && !isFullAccess(profile.role))) {
    throw new Error('Hanya staf Housekeeping atau Admin yang boleh mengubah status kamar.');
  }

  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const { error: roomErr } = await supabase.from('rooms').update({ status: newStatus }).eq('id', roomId);
  if (roomErr) throw new Error(`Gagal update status kamar: ${roomErr.message}`);

  const { error: logErr } = await supabase.from('housekeeping_log').insert({
    room_id: roomId,
    old_status: oldStatus,
    new_status: newStatus,
    changed_by: user?.id
  });
  if (logErr) throw new Error(`Gagal simpan log housekeeping: ${logErr.message}`);

  revalidatePath('/housekeeping');
  revalidatePath('/dashboard');
  revalidatePath('/room-status');
}
