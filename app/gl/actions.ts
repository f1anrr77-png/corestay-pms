'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';

// ---------- Chart of Accounts ----------
export async function createAccount(formData: FormData) {
  const supabase = createClient();
  const { error } = await supabase.from('gl_accounts').insert({
    code: String(formData.get('code')),
    name: String(formData.get('name')),
    account_type: String(formData.get('account_type'))
  });
  if (error) throw new Error(`Gagal simpan akun GL: ${error.message}`);
  revalidatePath('/gl');
}

export async function updateAccount(accountId: string, formData: FormData) {
  const supabase = createClient();
  const { error } = await supabase
    .from('gl_accounts')
    .update({
      code: String(formData.get('code')),
      name: String(formData.get('name')),
      account_type: String(formData.get('account_type'))
    })
    .eq('id', accountId);
  if (error) throw new Error(`Gagal update akun GL: ${error.message}`);
  revalidatePath('/gl');
}

export async function deleteAccount(accountId: string) {
  const supabase = createClient();
  const { count } = await supabase
    .from('gl_entries')
    .select('*', { count: 'exact', head: true })
    .eq('gl_account_id', accountId);

  if (count && count > 0) {
    throw new Error('Akun tidak bisa dihapus karena sudah punya jurnal. Hapus jurnalnya dulu.');
  }

  const { error } = await supabase.from('gl_accounts').delete().eq('id', accountId);
  if (error) throw new Error(`Gagal hapus akun GL: ${error.message}`);
  revalidatePath('/gl');
}

// ---------- Journal Entries ----------
export async function postJournalEntry(formData: FormData) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.id) throw new Error('Sesi login tidak valid.');

  const entryDate = String(formData.get('entry_date') || '');
  const description = String(formData.get('description') || '').trim();
  const debitAccountId = String(formData.get('debit_account_id') || '');
  const creditAccountId = String(formData.get('credit_account_id') || '');
  const amount = Number(formData.get('amount') || 0);
  const sourceRef = String(formData.get('source_ref') || '').trim();

  if (!entryDate) throw new Error('Tanggal jurnal wajib diisi.');
  if (!description) throw new Error('Deskripsi jurnal wajib diisi.');
  if (!debitAccountId || !creditAccountId) throw new Error('Akun debit dan kredit wajib dipilih.');
  if (debitAccountId === creditAccountId) throw new Error('Akun debit dan kredit tidak boleh sama.');
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Nominal jurnal harus lebih dari 0.');

  const { error } = await supabase.rpc('pms_manual_gl_post', {
    p_entry_date: entryDate,
    p_description: description,
    p_debit_account: debitAccountId,
    p_credit_account: creditAccountId,
    p_amount: Number(amount.toFixed(2)),
    p_source_ref: sourceRef || null,
    p_actor: user.id
  });
  if (error) throw new Error(`Gagal posting jurnal: ${error.message}`);

  revalidatePath('/gl');
  revalidatePath('/gl/laba-rugi');
  revalidatePath('/gl/neraca');
}

export async function updateJournalLine(_entryId: string, _formData: FormData) {
  throw new Error('Jurnal yang sudah diposting tidak dapat diedit. Gunakan reversal untuk koreksi audit trail.');
}

export async function deleteJournalLine(_entryId: string) {
  throw new Error('Jurnal posted tidak boleh dihapus. Gunakan reversal untuk koreksi audit trail.');
}

export async function reverseJournalEntry(entryId: string, formData: FormData) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.id) throw new Error('Sesi login tidak valid.');
  const reason = String(formData.get('reason') || '').trim();
  if (!reason) throw new Error('Alasan reversal wajib diisi.');
  const { error } = await supabase.rpc('reverse_gl_entry', { p_entry_id: entryId, p_reason: reason, p_actor: user.id });
  if (error) throw new Error(`Gagal reversal jurnal: ${error.message}`);
  revalidatePath('/gl');
  revalidatePath('/gl/laba-rugi');
  revalidatePath('/gl/neraca');
}
