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

  const entryDate = String(formData.get('entry_date'));
  const description = String(formData.get('description') || '');
  const debitAccountId = String(formData.get('debit_account_id'));
  const creditAccountId = String(formData.get('credit_account_id'));
  const amount = Number(formData.get('amount') || 0);
  const sourceRef = String(formData.get('source_ref') || '');

  const pairTag = sourceRef || `JV-${Date.now()}`;

  const { error } = await supabase.from('gl_entries').insert([
    {
      entry_date: entryDate,
      gl_account_id: debitAccountId,
      debit: amount,
      credit: 0,
      description,
      source_ref: pairTag,
      posted_by: user?.id
    },
    {
      entry_date: entryDate,
      gl_account_id: creditAccountId,
      debit: 0,
      credit: amount,
      description,
      source_ref: pairTag,
      posted_by: user?.id
    }
  ]);
  if (error) throw new Error(`Gagal posting jurnal: ${error.message}`);

  revalidatePath('/gl');
  revalidatePath('/gl/laba-rugi');
  revalidatePath('/gl/neraca');
}

export async function updateJournalLine(entryId: string, formData: FormData) {
  const supabase = createClient();
  const { error } = await supabase
    .from('gl_entries')
    .update({
      entry_date: String(formData.get('entry_date')),
      description: String(formData.get('description') || ''),
      debit: Number(formData.get('debit') || 0),
      credit: Number(formData.get('credit') || 0)
    })
    .eq('id', entryId);
  if (error) throw new Error(`Gagal update jurnal: ${error.message}`);

  revalidatePath('/gl');
  revalidatePath('/gl/laba-rugi');
  revalidatePath('/gl/neraca');
}

export async function deleteJournalLine(entryId: string) {
  const supabase = createClient();
  const { error } = await supabase.from('gl_entries').delete().eq('id', entryId);
  if (error) throw new Error(`Gagal hapus jurnal: ${error.message}`);

  revalidatePath('/gl');
  revalidatePath('/gl/laba-rugi');
  revalidatePath('/gl/neraca');
}
