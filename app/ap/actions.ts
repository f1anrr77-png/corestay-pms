'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { postApInvoiceToGL, postApPaymentToGL } from '@/lib/glPosting';

export async function createVendor(formData: FormData) {
  const supabase = createClient();
  const { error } = await supabase.from('vendors').insert({
    name: String(formData.get('name')),
    contact: String(formData.get('contact') || ''),
    address: String(formData.get('address') || '')
  });
  if (error) throw new Error(`Gagal simpan vendor: ${error.message}`);
  revalidatePath('/ap');
}

export async function createApInvoice(formData: FormData) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const amount = Number(formData.get('amount') || 0);
  const invoiceDate = String(formData.get('invoice_date') || '');
  const expenseAccountId = String(formData.get('expense_gl_account_id') || '');
  const vendorId = String(formData.get('vendor_id') || '');

  if (!vendorId) throw new Error('Vendor wajib dipilih.');
  if (!expenseAccountId) throw new Error('Akun biaya (GL) wajib dipilih.');
  if (!invoiceDate || isNaN(Date.parse(invoiceDate))) throw new Error('Tanggal invoice tidak valid.');
  if (amount <= 0) throw new Error('Nominal invoice harus lebih dari 0.');

  const { data: vendor } = await supabase.from('vendors').select('name').eq('id', vendorId).single();

  const { data: invoice, error } = await supabase.from('ap_invoices').insert({
    vendor_id: vendorId,
    invoice_no: String(formData.get('invoice_no') || ''),
    invoice_date: invoiceDate,
    due_date: String(formData.get('due_date') || null) || null,
    amount,
    expense_gl_account_id: expenseAccountId,
    notes: String(formData.get('notes') || ''),
    created_by: user?.id
  }).select('id').single();
  if (error || !invoice) throw new Error(`Gagal simpan invoice AP: ${error?.message ?? 'invoice tidak tersedia'}`);

  await postApInvoiceToGL(supabase, {
    amount,
    expenseAccountId,
    date: invoiceDate,
    description: `Tagihan ${vendor?.name ?? 'vendor'} (AP)`,
    postedBy: user?.id ?? null,
    sourceRef: `AP-INV-${invoice.id}`
  });

  await supabase.from('ap_invoices').update({ gl_posted_at: new Date().toISOString() }).eq('id', invoice.id);

  revalidatePath('/ap');
  revalidatePath('/gl');
}

export async function markApPaid(invoiceId: string, formData: FormData) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const method = String(formData.get('payment_method') || 'bank_transfer');
  const today = new Date().toISOString().slice(0, 10);

  const { data: invoice } = await supabase
    .from('ap_invoices')
    .select('id, amount, status, vendors(name)')
    .eq('id', invoiceId)
    .single();

  if (!invoice) throw new Error('Invoice AP tidak ditemukan.');
  if (invoice.status === 'paid') throw new Error('Invoice AP sudah dibayar.');

  const { error } = await supabase
    .from('ap_invoices')
    .update({ payment_method: method })
    .eq('id', invoiceId);
  if (error) throw new Error(`Gagal update metode pembayaran AP: ${error.message}`);

  if (invoice) {
    await postApPaymentToGL(supabase, {
      amount: Number(invoice.amount),
      method,
      date: today,
      description: `Pelunasan tagihan ${(invoice as any).vendors?.name ?? 'vendor'} (AP)`,
      postedBy: user?.id ?? null,
      sourceRef: `AP-PAY-${invoice.id}`
    });
  }

  const { error: paidErr } = await supabase.from('ap_invoices').update({ status: 'paid', paid_date: today, gl_posted_at: new Date().toISOString() }).eq('id', invoiceId).in('status',['unpaid','overdue']);
  if (paidErr) throw new Error(`Gagal finalisasi pembayaran AP: ${paidErr.message}`);

  revalidatePath('/ap');
  revalidatePath('/gl');
}
