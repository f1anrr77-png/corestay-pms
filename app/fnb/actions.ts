'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { postPaymentToGL, postDirectRevenueToGL } from '@/lib/glPosting';

// ---------- Menu Master ----------
export async function createMenuItem(formData: FormData) {
  const supabase = createClient();
  const price = Number(formData.get('price') || 0);
  const taxRate = Number(formData.get('tax_rate') || 0);
  const serviceRate = Number(formData.get('service_rate') || 0);

  if (!String(formData.get('name') || '').trim()) throw new Error('Nama menu wajib diisi.');
  if (price < 0) throw new Error('Harga tidak boleh negatif.');
  if (taxRate < 0 || taxRate > 100 || serviceRate < 0 || serviceRate > 100) {
    throw new Error('Tax % dan Service % harus di antara 0-100.');
  }

  const { error } = await supabase.from('fnb_menu_items').insert({
    name: String(formData.get('name')),
    outlet: String(formData.get('outlet')),
    revenue_account_id: String(formData.get('revenue_account_id')),
    price,
    tax_rate: taxRate,
    service_rate: serviceRate
  });
  if (error) throw new Error(`Gagal simpan menu item: ${error.message}`);
  revalidatePath('/fnb/menu');
}

export async function toggleMenuItemActive(itemId: string, current: boolean) {
  const supabase = createClient();
  const { error } = await supabase.from('fnb_menu_items').update({ is_active: !current }).eq('id', itemId);
  if (error) throw new Error(`Gagal update menu item: ${error.message}`);
  revalidatePath('/fnb/menu');
}

// ---------- Orders ----------
export async function createOrder(formData: FormData) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const outlet = String(formData.get('outlet'));
  const tableNumber = String(formData.get('table_number') || '');
  const reservationId = String(formData.get('reservation_id') || '') || null;
  const guestName = String(formData.get('guest_name') || '');

  const orderNumber = `FNB-${Date.now().toString().slice(-8)}`;

  const { data: order, error } = await supabase
    .from('fnb_orders')
    .insert({
      order_number: orderNumber,
      outlet,
      table_number: tableNumber || null,
      reservation_id: reservationId,
      guest_name: guestName || null,
      created_by: user?.id
    })
    .select()
    .single();

  if (error) throw new Error(error.message);

  revalidatePath('/fnb/pos');
  redirect(`/fnb/pos/${order.id}`);
}

export async function addOrderItem(orderId: string, formData: FormData) {
  const supabase = createClient();
  const menuItemId = String(formData.get('menu_item_id') || '');
  const qty = Number(formData.get('qty') || 1);

  if (!menuItemId) throw new Error('Menu item wajib dipilih.');
  if (!Number.isFinite(qty) || qty < 1) throw new Error('Qty minimal 1.');

  const { data: order } = await supabase.from('fnb_orders').select('status').eq('id', orderId).single();
  if (!order) throw new Error('Order tidak ditemukan.');
  if (order.status !== 'open') throw new Error('Order sudah diselesaikan.');
  const { data: menuItem } = await supabase.from('fnb_menu_items').select('price,is_active').eq('id', menuItemId).single();
  if (!menuItem || !menuItem.is_active) throw new Error('Menu tidak ditemukan atau sudah nonaktif.');

  const { error } = await supabase.from('fnb_order_items').insert({
    order_id: orderId,
    menu_item_id: menuItemId,
    qty,
    unit_price: menuItem?.price ?? 0
  });
  if (error) throw new Error(`Gagal tambah item order: ${error.message}`);

  revalidatePath(`/fnb/pos/${orderId}`);
}

export async function removeOrderItem(orderId: string, itemId: string) {
  const supabase = createClient();
  const { data: order } = await supabase.from('fnb_orders').select('status').eq('id', orderId).single();
  if (!order || order.status !== 'open') throw new Error('Item hanya dapat dihapus dari order yang masih open.');
  const { error } = await supabase.from('fnb_order_items').delete().eq('id', itemId).eq('order_id', orderId);
  if (error) throw new Error(`Gagal hapus item: ${error.message}`);
  revalidatePath(`/fnb/pos/${orderId}`);
}

async function computeOrderTotals(supabase: any, orderId: string) {
  const { data: items } = await supabase
    .from('fnb_order_items')
    .select('qty, unit_price, fnb_menu_items(tax_rate, service_rate)')
    .eq('order_id', orderId);

  let subtotal = 0, service = 0, tax = 0;
  for (const i of items ?? []) {
    const gross = Number(i.qty) * Number(i.unit_price);
    const svc = gross * (Number(i.fnb_menu_items?.service_rate ?? 0) / 100);
    const tx = (gross + svc) * (Number(i.fnb_menu_items?.tax_rate ?? 0) / 100);
    subtotal += gross;
    service += svc;
    tax += tx;
  }
  return { subtotal, service, tax, total: subtotal + service + tax, items: items ?? [] };
}

// ---------- Settlement Option 1: Bayar Langsung (walk-in / cash/card/qris di tempat) ----------
export async function settlePayNow(orderId: string, formData: FormData) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.id) throw new Error('Sesi login tidak valid.');
  const shiftId = String(formData.get('shift_id') || '');
  const method = String(formData.get('method') || 'cash');
  const businessDate = String(formData.get('business_date') || new Date().toISOString().slice(0, 10));
  if (!shiftId) throw new Error('Shift wajib dipilih.');
  const { error } = await supabase.rpc('pms_settle_fnb_direct', {
    p_order_id: orderId, p_shift_id: shiftId, p_method: method, p_actor: user.id, p_business_date: businessDate
  });
  if (error) throw new Error(`Gagal settlement F&B: ${error.message}`);
  revalidatePath('/fnb/pos');
  revalidatePath('/reports/shift-closing');
  revalidatePath('/dashboard');
  revalidatePath('/gl');
  revalidatePath('/gl/laba-rugi');
  revalidatePath('/gl/neraca');
}

// ---------- Settlement Option 2: Charge to Room (folio tamu in-house) ----------
export async function settleChargeToRoom(orderId: string, formData: FormData) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.id) throw new Error('Sesi login tidak valid.');
  const reservationId = String(formData.get('reservation_id') || '');
  const businessDate = String(formData.get('business_date') || new Date().toISOString().slice(0, 10));
  if (!reservationId) throw new Error('Reservasi tujuan wajib dipilih.');
  const { error } = await supabase.rpc('pms_settle_fnb_room', {
    p_order_id: orderId, p_reservation_id: reservationId, p_actor: user.id, p_business_date: businessDate
  });
  if (error) throw new Error(`Gagal charge F&B ke kamar: ${error.message}`);
  revalidatePath('/fnb/pos');
  revalidatePath(`/billing/${reservationId}`);
  revalidatePath('/reservations');
}

// ---------- Settlement Option 3: City Ledger (perusahaan, bukan kamar tertentu) ----------
export async function settleChargeToAR(orderId: string, formData: FormData) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.id) throw new Error('Sesi login tidak valid.');

  const arAccountId = String(formData.get('ar_account_id') || '');
  const businessDate = String(formData.get('business_date') || new Date().toISOString().slice(0, 10));
  if (!arAccountId) throw new Error('Akun City Ledger wajib dipilih.');

  const { error } = await supabase.rpc('pms_settle_fnb_ar', {
    p_order_id: orderId,
    p_ar_account_id: arAccountId,
    p_actor: user.id,
    p_business_date: businessDate
  });
  if (error) throw new Error(`Gagal settlement F&B ke City Ledger: ${error.message}`);

  revalidatePath('/fnb/pos');
  revalidatePath('/ar');
  revalidatePath('/gl');
}
