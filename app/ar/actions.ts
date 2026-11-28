'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { postArPaymentToGL } from '@/lib/glPosting';

export async function createArAccount(formData: FormData) {
  const supabase = createClient();
  const { error } = await supabase.from('ar_accounts').insert({
    company_name: String(formData.get('company_name')),
    contact: String(formData.get('contact') || ''),
    credit_limit: Number(formData.get('credit_limit') || 0)
  });
  if (error) throw new Error(`Gagal simpan perusahaan AR: ${error.message}`);
  revalidatePath('/ar');
}

// Untuk AR yang dibuat manual di sini (bukan otomatis dari Checkout ke City Ledger atau
// F&B ke AR) — revenue-nya TIDAK melalui folio_items, jadi tidak akan ter-cover oleh
// posting otomatis Night Audit. Karena itu, di sini kita posting sendiri ke GL saat itu
// juga: Debit Guest Ledger/AR, Kredit akun Revenue yang dipilih.
export async function createArInvoice(formData: FormData) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const amount = Number(formData.get('amount') || 0);
  const invoiceDate = String(formData.get('invoice_date') || '');
  const revenueAccountId = String(formData.get('revenue_account_id') || '');
  const arAccountId = String(formData.get('ar_account_id') || '');

  if (!arAccountId) throw new Error('Perusahaan (AR Account) wajib dipilih.');
  if (!revenueAccountId) throw new Error('Akun revenue wajib dipilih.');
  if (!invoiceDate || isNaN(Date.parse(invoiceDate))) throw new Error('Tanggal invoice tidak valid.');
  if (amount <= 0) throw new Error('Nominal invoice harus lebih dari 0.');

  const { data: arAccount } = await supabase.from('ar_accounts').select('company_name').eq('id', arAccountId).single();

  const { error } = await supabase.from('ar_invoices').insert({
    ar_account_id: arAccountId,
    invoice_no: String(formData.get('invoice_no') || ''),
    invoice_date: invoiceDate,
    due_date: String(formData.get('due_date') || null) || null,
    amount,
    revenue_account_id: revenueAccountId,
    notes: String(formData.get('notes') || ''),
    created_by: user?.id
  });
  if (error) throw new Error(`Gagal simpan invoice AR: ${error.message}`);

  const { data: guestArGl } = await supabase.from('gl_accounts').select('id').eq('code', '1100').single();
  const { data: revenueGl } = await supabase.from('revenue_accounts').select('name').eq('id', revenueAccountId).single();

  if (guestArGl) {
    const ref = `AR-INV-${Date.now()}`;
    await supabase.from('gl_entries').insert({
      entry_date: invoiceDate,
      gl_account_id: guestArGl.id,
      debit: amount,
      credit: 0,
      description: `Invoice AR ${arAccount?.company_name ?? ''}`,
      source_ref: ref,
      posted_by: user?.id
    });
    const { data: revAccount } = await supabase.from('revenue_accounts').select('category').eq('id', revenueAccountId).single();
    const codeMap: Record<string, string> = { room: '4000', food: '4100', beverage: '4100', fb_sundry: '4100', other_sundry: '4200' };
    const glCode = codeMap[revAccount?.category ?? 'other_sundry'] ?? '4200';
    const { data: revenueGlAccount } = await supabase.from('gl_accounts').select('id').eq('code', glCode).single();
    if (revenueGlAccount) {
      await supabase.from('gl_entries').insert({
        entry_date: invoiceDate,
        gl_account_id: revenueGlAccount.id,
        debit: 0,
        credit: amount,
        description: `Invoice AR ${arAccount?.company_name ?? ''} — ${revenueGl?.name ?? ''}`,
        source_ref: ref,
        posted_by: user?.id
      });
    }
  }

  revalidatePath('/ar');
  revalidatePath('/gl');
}

export async function markArPaid(invoiceId: string, formData: FormData) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const method = String(formData.get('payment_method') || 'bank_transfer');
  const today = new Date().toISOString().slice(0, 10);

  const { data: invoice } = await supabase
    .from('ar_invoices')
    .select('amount, ar_accounts(company_name)')
    .eq('id', invoiceId)
    .single();

  const { error } = await supabase
    .from('ar_invoices')
    .update({ status: 'paid', paid_date: today, payment_method: method })
    .eq('id', invoiceId);
  if (error) throw new Error(`Gagal update status AR: ${error.message}`);

  if (invoice) {
    await postArPaymentToGL(supabase, {
      amount: Number(invoice.amount),
      method,
      date: today,
      description: `Pelunasan AR ${(invoice as any).ar_accounts?.company_name ?? ''}`,
      postedBy: user?.id ?? null
    });
  }

  revalidatePath('/ar');
  revalidatePath('/gl');
}
