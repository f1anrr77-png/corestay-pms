'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { checkOutReservation, checkOutToCityLedger } from '@/app/reservations/actions';
import { AUTH_ENABLED } from '@/lib/devConfig';

export async function postCharge(reservationId: string, formData: FormData) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const revenueAccountId = String(formData.get('revenue_account_id'));
  const description = String(formData.get('description') || '');
  const qty = Number(formData.get('qty') || 1);
  const amount = Number(formData.get('amount') || 0);
  const serviceRate = Number(formData.get('service_rate') || 0);
  const taxRate = Number(formData.get('tax_rate') || 0);

  const gross = qty * amount;
  const serviceAmount = gross * (serviceRate / 100);
  const taxAmount = (gross + serviceAmount) * (taxRate / 100);

  const { error } = await supabase.from('folio_items').insert({
    reservation_id: reservationId,
    revenue_account_id: revenueAccountId,
    description,
    qty,
    amount: gross,
    service_amount: serviceAmount,
    tax_amount: taxAmount,
    posted_by: user?.id,
    transaction_date: new Date().toISOString().slice(0, 10),
    source_ref: `MANUAL-${reservationId}-${crypto.randomUUID()}`
  });
  if (error) throw new Error(`Gagal simpan charge: ${error.message}`);

  revalidatePath(`/billing/${reservationId}`);
}

// ---------- Change Room ----------
export async function changeRoom(reservationId: string, currentRoomId: string, formData: FormData) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const newRoomId = String(formData.get('new_room_id') || '');
  const reason = String(formData.get('reason') || '').trim();
  if (!newRoomId) throw new Error('Kamar tujuan wajib dipilih.');
  if (newRoomId === currentRoomId) return;

  if (AUTH_ENABLED) {
    if (!user?.id) throw new Error('Sesi login tidak valid.');
    const { error } = await supabase.rpc('pms_change_room', { p_reservation_id: reservationId, p_from: currentRoomId, p_to: newRoomId, p_reason: reason, p_actor: user.id });
    if (error) throw new Error(`Gagal pindah kamar: ${error.message}`);
  } else {
    const { data: newRoom } = await supabase.from('rooms').select('status').eq('id', newRoomId).single();
    if (!newRoom || !['vacant_clean','inspected'].includes(newRoom.status)) throw new Error('Kamar tujuan tidak tersedia.');
    const { error } = await supabase.from('reservations').update({ room_id: newRoomId }).eq('id', reservationId);
    if (error) throw new Error(`Gagal pindah kamar: ${error.message}`);
    await supabase.from('rooms').update({ status: 'occupied' }).eq('id', newRoomId);
    await supabase.from('rooms').update({ status: 'vacant_dirty' }).eq('id', currentRoomId);
  }
  revalidatePath(`/billing/${reservationId}`); revalidatePath('/reservations'); revalidatePath('/housekeeping'); revalidatePath('/room-status');
}

// ---------- Transfer Bill (group guests / split folio) ----------
export async function transferBillItems(fromReservationId: string, formData: FormData) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const toReservationId = String(formData.get('to_reservation_id') || '');
  const itemIds = formData.getAll('item_ids').map((v) => String(v)).filter(Boolean);
  if (!toReservationId || itemIds.length === 0) throw new Error('Pilih kamar tujuan dan minimal satu item untuk dipindahkan.');
  if (AUTH_ENABLED) {
    if (!user?.id) throw new Error('Sesi login tidak valid.');
    const { error } = await supabase.rpc('pms_transfer_bill_items', { p_from: fromReservationId, p_to: toReservationId, p_item_ids: itemIds, p_actor: user.id });
    if (error) throw new Error(`Gagal transfer item bill: ${error.message}`);
  } else {
    for (const itemId of itemIds) {
      const { error } = await supabase.from('folio_items').update({ reservation_id: toReservationId }).eq('id', itemId).eq('reservation_id', fromReservationId);
      if (error) throw new Error(`Gagal transfer item bill: ${error.message}`);
    }
  }
  revalidatePath(`/billing/${fromReservationId}`); revalidatePath(`/billing/${toReservationId}`);
}

// ---------- Full Check-Out from Folio (validates balance, then goes to printable bill) ----------
export async function checkOutWithPrint(reservationId: string, roomId: string) {
  await checkOutReservation(reservationId, roomId);
  redirect(`/billing/${reservationId}/print`);
}

export async function checkOutToCityLedgerWithPrint(reservationId: string, roomId: string, formData: FormData) {
  await checkOutToCityLedger(reservationId, roomId, formData);
  redirect(`/billing/${reservationId}/print`);
}

// ---------- Koreksi Transaksi (edit/hapus item folio yang salah input) ----------
export async function correctFolioItem(reservationId: string, itemId: string, formData: FormData) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const reason = String(formData.get('reason') || '');
  if (!reason) throw new Error('Alasan koreksi wajib diisi.');

  const qty = Number(formData.get('qty') || 1);
  const amount = Number(formData.get('amount') || 0);
  const serviceAmount = Number(formData.get('service_amount') || 0);
  const taxAmount = Number(formData.get('tax_amount') || 0);
  if (qty <= 0) throw new Error('Qty harus lebih dari 0.');
  if (amount < 0 || serviceAmount < 0 || taxAmount < 0) throw new Error('Nominal tidak boleh negatif.');

  const { data: original } = await supabase.from('folio_items').select('description').eq('id', itemId).single();

  const { error } = await supabase
    .from('folio_items')
    .update({
      qty,
      amount,
      service_amount: serviceAmount,
      tax_amount: taxAmount,
      description: `${original?.description ?? ''} [Dikoreksi oleh staf — ${reason}]`
    })
    .eq('id', itemId);
  if (error) throw new Error(`Gagal koreksi transaksi: ${error.message}`);

  revalidatePath(`/billing/${reservationId}`);
}

export async function voidFolioItem(reservationId: string, itemId: string, formData: FormData) {
  const supabase = createClient();
  const reason = String(formData.get('reason') || '');
  if (!reason) throw new Error('Alasan pembatalan wajib diisi.');

  const { data: original } = await supabase.from('folio_items').select('description').eq('id', itemId).single();

  // Di-nol-kan & diberi keterangan, bukan dihapus fisik — supaya tetap ada jejak
  // audit (standar akuntansi: transaksi salah di-void/dibatalkan, bukan dihilangkan).
  const { error } = await supabase
    .from('folio_items')
    .update({
      amount: 0,
      service_amount: 0,
      tax_amount: 0,
      description: `[DIBATALKAN — ${reason}] ${original?.description ?? ''}`
    })
    .eq('id', itemId);
  if (error) throw new Error(`Gagal batalkan transaksi: ${error.message}`);

  revalidatePath(`/billing/${reservationId}`);
}

// ---------- Split Bill (pisahkan folio jadi beberapa tagihan untuk pembayar berbeda) ----------
export async function splitBillItems(reservationId: string, formData: FormData) {
  const supabase = createClient();
  const billGroup = Number(formData.get('bill_group') || 2);
  const itemIds = formData.getAll('item_ids').map((v) => String(v));

  if (itemIds.length === 0) throw new Error('Pilih minimal satu item untuk dipisah ke Bill lain.');

  for (const itemId of itemIds) {
    const { error } = await supabase.from('folio_items').update({ bill_group: billGroup }).eq('id', itemId);
    if (error) throw new Error(`Gagal split bill: ${error.message}`);
  }

  revalidatePath(`/billing/${reservationId}`);
}
