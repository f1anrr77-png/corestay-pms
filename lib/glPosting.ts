import { SupabaseClient } from '@supabase/supabase-js';

const GL_CODE = {
  CASH: '1000',
  BANK: '1010',
  GUEST_AR: '1100',
  AP: '2000',
  TAX: '2200',
};

async function getAccountId(supabase: SupabaseClient, code: string) {
  const { data, error } = await supabase.from('gl_accounts').select('id').eq('code', code).single();
  if (error || !data) throw new Error(`Akun GL ${code} tidak ditemukan. Cek Chart of Accounts.`);
  return data.id as string;
}

function cashOrBankCode(method: string) {
  if (method === 'cash') return GL_CODE.CASH;
  if (['card', 'bank_transfer', 'ewallet', 'qris'].includes(method)) return GL_CODE.BANK;
  throw new Error(`Metode pembayaran ${method} tidak valid untuk posting kas/bank.`);
}

type Line = { gl_account_id: string; debit: number; credit: number; description?: string };

async function postBatch(supabase: SupabaseClient, sourceRef: string, date: string, description: string, lines: Line[], postedBy: string | null) {
  if (!sourceRef.trim()) throw new Error('source_ref jurnal wajib diisi.');
  if (!lines.length) throw new Error('Jurnal tidak memiliki baris.');
  const totalDebit = lines.reduce((s, l) => s + Number(l.debit || 0), 0);
  const totalCredit = lines.reduce((s, l) => s + Number(l.credit || 0), 0);
  if (Math.abs(totalDebit - totalCredit) > 0.01) throw new Error(`Jurnal tidak balance: debit ${totalDebit} vs kredit ${totalCredit}.`);
  if (lines.some(l => l.debit < 0 || l.credit < 0 || (l.debit > 0 && l.credit > 0))) {
    throw new Error('Setiap baris GL harus debit atau kredit dan tidak boleh negatif.');
  }

  const { error } = await supabase.rpc('post_gl_batch', {
    p_source_ref: sourceRef,
    p_entry_date: date,
    p_description: description,
    p_posted_by: postedBy,
    p_lines: lines,
  });
  if (error) throw new Error(`Gagal posting GL ${sourceRef}: ${error.message}`);
}

export async function postPaymentToGL(supabase: SupabaseClient, opts: { amount: number; method: string; date: string; description: string; postedBy: string | null; sourceRef?: string }) {
  if (!(opts.amount > 0)) throw new Error('Nominal pembayaran harus lebih dari 0.');
  const debitAccount = await getAccountId(supabase, cashOrBankCode(opts.method));
  const creditAccount = await getAccountId(supabase, GL_CODE.GUEST_AR);
  const ref = opts.sourceRef || `PAY-${crypto.randomUUID()}`;
  await postBatch(supabase, ref, opts.date, opts.description, [
    { gl_account_id: debitAccount, debit: opts.amount, credit: 0 },
    { gl_account_id: creditAccount, debit: 0, credit: opts.amount },
  ], opts.postedBy);
}

export async function postDirectRevenueToGL(supabase: SupabaseClient, opts: { amount: number; method: string; revenueGlAccountId: string; date: string; description: string; postedBy: string | null; sourceRef: string }) {
  if (!(opts.amount > 0)) throw new Error('Revenue harus lebih dari 0.');
  await postBatch(supabase, opts.sourceRef, opts.date, opts.description, [
    { gl_account_id: await getAccountId(supabase, cashOrBankCode(opts.method)), debit: opts.amount, credit: 0 },
    { gl_account_id: opts.revenueGlAccountId, debit: 0, credit: opts.amount },
  ], opts.postedBy);
}

export async function postDirectRevenueBreakdownToGL(supabase: SupabaseClient, opts: { subtotal: number; service: number; tax: number; method: string; revenueAccountId: string; date: string; description: string; postedBy: string | null; sourceRef: string }) {
  if (!(opts.subtotal > 0)) throw new Error('Revenue harus lebih dari 0.');
  const total = Number((opts.subtotal + Math.max(0, opts.service) + Math.max(0, opts.tax)).toFixed(2));
  const lines: Line[] = [
    { gl_account_id: await getAccountId(supabase, cashOrBankCode(opts.method)), debit: total, credit: 0 },
    { gl_account_id: opts.revenueAccountId, debit: 0, credit: Number(opts.subtotal.toFixed(2)) }
  ];
  if (opts.service > 0) lines.push({ gl_account_id: await getAccountId(supabase, '2210'), debit: 0, credit: Number(opts.service.toFixed(2)) });
  if (opts.tax > 0) lines.push({ gl_account_id: await getAccountId(supabase, GL_CODE.TAX), debit: 0, credit: Number(opts.tax.toFixed(2)) });
  await postBatch(supabase, opts.sourceRef, opts.date, opts.description, lines, opts.postedBy);
}

export async function postApInvoiceToGL(supabase: SupabaseClient, opts: { amount: number; expenseAccountId: string; date: string; description: string; postedBy: string | null; sourceRef?: string }) {
  if (!(opts.amount > 0)) throw new Error('Nominal AP harus lebih dari 0.');
  const creditAccount = await getAccountId(supabase, GL_CODE.AP);
  const ref = opts.sourceRef || `AP-INV-${crypto.randomUUID()}`;
  await postBatch(supabase, ref, opts.date, opts.description, [
    { gl_account_id: opts.expenseAccountId, debit: opts.amount, credit: 0 },
    { gl_account_id: creditAccount, debit: 0, credit: opts.amount },
  ], opts.postedBy);
}

export async function postApPaymentToGL(supabase: SupabaseClient, opts: { amount: number; method: string; date: string; description: string; postedBy: string | null; sourceRef?: string }) {
  if (!(opts.amount > 0)) throw new Error('Nominal pembayaran AP harus lebih dari 0.');
  const debitAccount = await getAccountId(supabase, GL_CODE.AP);
  const creditAccount = await getAccountId(supabase, cashOrBankCode(opts.method));
  const ref = opts.sourceRef || `AP-PAY-${crypto.randomUUID()}`;
  await postBatch(supabase, ref, opts.date, opts.description, [
    { gl_account_id: debitAccount, debit: opts.amount, credit: 0 },
    { gl_account_id: creditAccount, debit: 0, credit: opts.amount },
  ], opts.postedBy);
}

export async function postArPaymentToGL(supabase: SupabaseClient, opts: { amount: number; method: string; date: string; description: string; postedBy: string | null; sourceRef?: string }) {
  if (!(opts.amount > 0)) throw new Error('Nominal pembayaran AR harus lebih dari 0.');
  const debitAccount = await getAccountId(supabase, cashOrBankCode(opts.method));
  const creditAccount = await getAccountId(supabase, GL_CODE.GUEST_AR);
  const ref = opts.sourceRef || `AR-PAY-${crypto.randomUUID()}`;
  await postBatch(supabase, ref, opts.date, opts.description, [
    { gl_account_id: debitAccount, debit: opts.amount, credit: 0 },
    { gl_account_id: creditAccount, debit: 0, credit: opts.amount },
  ], opts.postedBy);
}

const CATEGORY_TO_GL_CODE: Record<string, string> = {
  room: '4000', food: '4100', beverage: '4100', fb_sundry: '4100', other_sundry: '4200'
};

export async function postNightAuditRevenueToGL(supabase: SupabaseClient, date: string, postedBy: string | null) {
  const sourceRef = `NIGHT-AUDIT-${date}`;
  const { data: folioRows, error } = await supabase
    .from('folio_items')
    .select('amount, service_amount, tax_amount, revenue_account_id, revenue_accounts(code)')
    .eq('transaction_date', date);
  if (error) throw new Error(`Gagal membaca folio untuk Night Audit: ${error.message}`);
  if (!folioRows?.length) return { posted: false, total: 0 };

  const revenue: Record<string, number> = {};
  let service = 0, tax = 0, grandTotal = 0;
  for (const r of folioRows) {
    const amount = Number(r.amount || 0);
    const svc = Number(r.service_amount || 0);
    const tx = Number(r.tax_amount || 0);
    const gross = amount + svc + tx;
    if (gross <= 0) continue;
    const accountId = r.revenue_account_id as string;
    revenue[accountId] = (revenue[accountId] || 0) + amount;
    service += svc;
    tax += tx;
    grandTotal += gross;
  }
  if (grandTotal <= 0) return { posted: false, total: 0 };

  const lines: Line[] = [{ gl_account_id: await getAccountId(supabase, GL_CODE.GUEST_AR), debit: grandTotal, credit: 0 }];
  for (const [accountId, amount] of Object.entries(revenue)) {
    if (amount > 0) lines.push({ gl_account_id: accountId, debit: 0, credit: Number(amount.toFixed(2)) });
  }
  if (service > 0) lines.push({ gl_account_id: await getAccountId(supabase, '2210'), debit: 0, credit: Number(service.toFixed(2)) });
  if (tax > 0) lines.push({ gl_account_id: await getAccountId(supabase, GL_CODE.TAX), debit: 0, credit: Number(tax.toFixed(2)) });
  await postBatch(supabase, sourceRef, date, `Revenue harian ${date} (auto Night Audit)`, lines, postedBy);
  return { posted: true, total: Number(grandTotal.toFixed(2)) };
}
