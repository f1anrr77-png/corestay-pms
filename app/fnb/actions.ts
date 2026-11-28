'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { postPaymentToGL } from '@/lib/glPosting';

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

  const { data: menuItem } = await supabase.from('fnb_menu_items').select('price').eq('id', menuItemId).single();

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
  await supabase.from('fnb_order_items').delete().eq('id', itemId);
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

  const { data: order } = await supabase.from('fnb_orders').select('*').eq('id', orderId).single();
  const { subtotal, service, tax, total, items } = await computeOrderTotals(supabase, orderId);

  if (items.length === 0) throw new Error('Order belum ada item.');

  const shiftId = String(formData.get('shift_id'));
  const method = String(formData.get('method'));

  // Post revenue per item (reservation_id null -> tetap masuk laporan revenue harian,
  // tapi tidak terikat folio tamu tertentu — ini transaksi F&B berdiri sendiri)
  const { data: rawItems } = await supabase
    .from('fnb_order_items')
    .select('*, fnb_menu_items(revenue_account_id, tax_rate, service_rate, name)')
    .eq('order_id', orderId);

  for (const i of rawItems ?? []) {
    const gross = Number(i.qty) * Number(i.unit_price);
    const svc = gross * (Number(i.fnb_menu_items?.service_rate ?? 0) / 100);
    const tx = (gross + svc) * (Number(i.fnb_menu_items?.tax_rate ?? 0) / 100);
    await supabase.from('folio_items').insert({
      reservation_id: order.reservation_id,
      revenue_account_id: i.fnb_menu_items?.revenue_account_id,
      description: `${i.fnb_menu_items?.name} x${i.qty} (${order.order_number})`,
      qty: i.qty,
      amount: gross,
      service_amount: svc,
      tax_amount: tx,
      posted_by: user?.id
    });
  }

  await supabase.from('payments').insert({
    reservation_id: order.reservation_id,
    shift_id: shiftId,
    amount: total,
    method,
    received_by: user?.id,
    notes: `F&B ${order.order_number} (${order.outlet})`
  });

  await postPaymentToGL(supabase, {
    amount: total,
    method,
    date: new Date().toISOString().slice(0, 10),
    description: `F&B ${order.order_number} — ${order.outlet}`,
    postedBy: user?.id ?? null
  });

  await supabase
    .from('fnb_orders')
    .update({ status: 'paid', subtotal, service_amount: service, tax_amount: tax, total, settled_at: new Date().toISOString() })
    .eq('id', orderId);

  revalidatePath('/fnb/pos');
  revalidatePath('/reports/shift-closing');
  revalidatePath('/dashboard');
  revalidatePath('/gl');
}

// ---------- Settlement Option 2: Charge to Room (folio tamu in-house) ----------
export async function settleChargeToRoom(orderId: string, formData: FormData) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const reservationId = String(formData.get('reservation_id'));
  const { data: order } = await supabase.from('fnb_orders').select('*').eq('id', orderId).single();
  const { subtotal, service, tax, total } = await computeOrderTotals(supabase, orderId);

  const { data: rawItems } = await supabase
    .from('fnb_order_items')
    .select('*, fnb_menu_items(revenue_account_id, tax_rate, service_rate, name)')
    .eq('order_id', orderId);

  if (!rawItems || rawItems.length === 0) throw new Error('Order belum ada item.');

  for (const i of rawItems) {
    const gross = Number(i.qty) * Number(i.unit_price);
    const svc = gross * (Number(i.fnb_menu_items?.service_rate ?? 0) / 100);
    const tx = (gross + svc) * (Number(i.fnb_menu_items?.tax_rate ?? 0) / 100);
    await supabase.from('folio_items').insert({
      reservation_id: reservationId,
      revenue_account_id: i.fnb_menu_items?.revenue_account_id,
      description: `${i.fnb_menu_items?.name} x${i.qty} (${order.order_number})`,
      qty: i.qty,
      amount: gross,
      service_amount: svc,
      tax_amount: tx,
      posted_by: user?.id
    });
  }

  await supabase
    .from('fnb_orders')
    .update({
      status: 'charged_to_room',
      reservation_id: reservationId,
      subtotal, service_amount: service, tax_amount: tax, total,
      settled_at: new Date().toISOString()
    })
    .eq('id', orderId);

  revalidatePath('/fnb/pos');
  revalidatePath(`/billing/${reservationId}`);
  revalidatePath('/reservations');
}

// ---------- Settlement Option 3: City Ledger (perusahaan, bukan kamar tertentu) ----------
export async function settleChargeToAR(orderId: string, formData: FormData) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const arAccountId = String(formData.get('ar_account_id'));
  const { data: order } = await supabase.from('fnb_orders').select('*').eq('id', orderId).single();
  const { subtotal, service, tax, total } = await computeOrderTotals(supabase, orderId);

  const { data: rawItems } = await supabase
    .from('fnb_order_items')
    .select('*, fnb_menu_items(revenue_account_id, tax_rate, service_rate, name)')
    .eq('order_id', orderId);

  if (!rawItems || rawItems.length === 0) throw new Error('Order belum ada item.');

  for (const i of rawItems) {
    const gross = Number(i.qty) * Number(i.unit_price);
    const svc = gross * (Number(i.fnb_menu_items?.service_rate ?? 0) / 100);
    const tx = (gross + svc) * (Number(i.fnb_menu_items?.tax_rate ?? 0) / 100);
    await supabase.from('folio_items').insert({
      reservation_id: null,
      revenue_account_id: i.fnb_menu_items?.revenue_account_id,
      description: `${i.fnb_menu_items?.name} x${i.qty} (${order.order_number})`,
      qty: i.qty,
      amount: gross,
      service_amount: svc,
      tax_amount: tx,
      posted_by: user?.id
    });
  }

  await supabase.from('ar_invoices').insert({
    ar_account_id: arAccountId,
    reservation_id: null,
    invoice_no: order.order_number,
    invoice_date: new Date().toISOString().slice(0, 10),
    amount: total,
    notes: `F&B ${order.outlet}${order.table_number ? ' - Meja ' + order.table_number : ''}`,
    created_by: user?.id
  });

  await supabase
    .from('fnb_orders')
    .update({ status: 'charged_to_ar', subtotal, service_amount: service, tax_amount: tax, total, settled_at: new Date().toISOString() })
    .eq('id', orderId);

  revalidatePath('/fnb/pos');
  revalidatePath('/ar');
}
