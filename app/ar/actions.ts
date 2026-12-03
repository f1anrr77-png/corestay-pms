'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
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
    .select('id, amount, status, ar_accounts(company_name)')
    .eq('id', invoiceId)
    .single();

  if (!invoice) throw new Error('Invoice AR tidak ditemukan.');
  if (invoice.status === 'paid') throw new Error('Invoice AR sudah dibayar.');

  if (invoice) {
    await postArPaymentToGL(supabase, {
      amount: Number(invoice.amount),
      method,
      date: today,
      description: `Pelunasan AR ${(invoice as any).ar_accounts?.company_name ?? ''}`,
      postedBy: user?.id ?? null,
      sourceRef: `AR-PAY-${invoice.id}`
    });
  }

  const { error: paidErr } = await supabase.from('ar_invoices').update({ status: 'paid', paid_date: today, payment_method: method, gl_posted_at: new Date().toISOString() }).eq('id', invoiceId).in('status',['unpaid','overdue']);
  if (paidErr) throw new Error(`Gagal finalisasi pembayaran AR: ${paidErr.message}`);

  revalidatePath('/ar');
  revalidatePath('/gl');
}

// --- KONTROL APPROVE AR (City Ledger) --------------------------------------
// Invoice AR yang datang dari Checkout ke City Ledger (dibuat staf front
// office) wajib di-approve Finance dulu sebelum resmi jadi piutang aktif.
// Setelah approve, nomor kuitansi penagihan otomatis diterbitkan (siap cetak
// di /ar/[invoiceId]/receipt).
export async function approveArInvoice(invoiceId: string) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const { data: invoice } = await supabase.from('ar_invoices').select('approval_status, receipt_no').eq('id', invoiceId).single();
  if (!invoice) throw new Error('Invoice tidak ditemukan.');
  if (invoice.approval_status !== 'pending') throw new Error('Invoice ini sudah diproses sebelumnya.');

  const { data: receiptNoResult } = await supabase.rpc('next_ar_receipt_no');
  const receiptNo = receiptNoResult || `KP-${Date.now()}`; // fallback kalau migrasi belum dijalankan

  const { error } = await supabase
    .from('ar_invoices')
    .update({
      approval_status: 'approved',
      approved_by: user?.id,
      approved_at: new Date().toISOString(),
      receipt_no: receiptNo
    })
    .eq('id', invoiceId);
  if (error) throw new Error(`Gagal approve invoice: ${error.message}`);

  revalidatePath('/ar');
  revalidatePath('/ar/approval');
  redirect(`/ar/${invoiceId}/receipt`);
}

export async function rejectArInvoice(invoiceId: string, formData: FormData) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const reason = String(formData.get('reason') || '').trim();
  if (!reason) throw new Error('Alasan penolakan wajib diisi.');

  const { data: invoice } = await supabase.from('ar_invoices').select('approval_status').eq('id', invoiceId).single();
  if (!invoice) throw new Error('Invoice tidak ditemukan.');
  if (invoice.approval_status !== 'pending') throw new Error('Invoice ini sudah diproses sebelumnya.');

  const { error } = await supabase
    .from('ar_invoices')
    .update({
      approval_status: 'rejected',
      status: 'cancelled',
      approved_by: user?.id,
      approved_at: new Date().toISOString(),
      rejection_reason: reason
    })
    .eq('id', invoiceId);
  if (error) throw new Error(`Gagal tolak invoice: ${error.message}`);

  revalidatePath('/ar');
  revalidatePath('/ar/approval');
}
