// Jembatan otomatis Transaksi Harian -> General Ledger.
// Semua fungsi di sini menghasilkan jurnal double-entry yang benar (Debit = Kredit)
// dan aman dijalankan berulang untuk tanggal yang sama (idempotent) di bagian
// posting revenue harian, supaya tidak terjadi double-posting.

const GL_CODE = {
  CASH: '1000',
  BANK: '1010',
  GUEST_AR: '1100', // Guest Ledger / Accounts Receivable - Trade (termasuk City Ledger)
  AP: '2000'
};

async function getAccountId(supabase: any, code: string) {
  const { data } = await supabase.from('gl_accounts').select('id').eq('code', code).single();
  if (!data) throw new Error(`Akun GL dengan kode ${code} tidak ditemukan. Cek Chart of Accounts.`);
  return data.id;
}

function cashOrBankCode(method: string) {
  return method === 'cash' ? GL_CODE.CASH : GL_CODE.BANK;
}

// Dipanggil setiap ada pembayaran tamu/F&B diterima (real-time, bukan menunggu Night Audit)
// Debit Cash/Bank, Kredit Guest Ledger (AR) — melunasi sebagian/seluruh tagihan yang sudah diakui.
export async function postPaymentToGL(supabase: any, opts: { amount: number; method: string; date: string; description: string; postedBy: string | null }) {
  const debitAccount = await getAccountId(supabase, cashOrBankCode(opts.method));
  const creditAccount = await getAccountId(supabase, GL_CODE.GUEST_AR);
  const ref = `PAY-${Date.now()}`;

  await supabase.from('gl_entries').insert([
    { entry_date: opts.date, gl_account_id: debitAccount, debit: opts.amount, credit: 0, description: opts.description, source_ref: ref, posted_by: opts.postedBy },
    { entry_date: opts.date, gl_account_id: creditAccount, debit: 0, credit: opts.amount, description: opts.description, source_ref: ref, posted_by: opts.postedBy }
  ]);
}

// Dipanggil saat AP invoice dibuat — Debit akun beban yang dipilih, Kredit Accounts Payable.
export async function postApInvoiceToGL(supabase: any, opts: { amount: number; expenseAccountId: string; date: string; description: string; postedBy: string | null }) {
  const creditAccount = await getAccountId(supabase, GL_CODE.AP);
  const ref = `AP-INV-${Date.now()}`;

  await supabase.from('gl_entries').insert([
    { entry_date: opts.date, gl_account_id: opts.expenseAccountId, debit: opts.amount, credit: 0, description: opts.description, source_ref: ref, posted_by: opts.postedBy },
    { entry_date: opts.date, gl_account_id: creditAccount, debit: 0, credit: opts.amount, description: opts.description, source_ref: ref, posted_by: opts.postedBy }
  ]);
}

// Dipanggil saat AP invoice dilunasi — Debit Accounts Payable, Kredit Cash/Bank.
export async function postApPaymentToGL(supabase: any, opts: { amount: number; method: string; date: string; description: string; postedBy: string | null }) {
  const debitAccount = await getAccountId(supabase, GL_CODE.AP);
  const creditAccount = await getAccountId(supabase, cashOrBankCode(opts.method));
  const ref = `AP-PAY-${Date.now()}`;

  await supabase.from('gl_entries').insert([
    { entry_date: opts.date, gl_account_id: debitAccount, debit: opts.amount, credit: 0, description: opts.description, source_ref: ref, posted_by: opts.postedBy },
    { entry_date: opts.date, gl_account_id: creditAccount, debit: 0, credit: opts.amount, description: opts.description, source_ref: ref, posted_by: opts.postedBy }
  ]);
}

// Dipanggil saat AR invoice (City Ledger) dilunasi — Debit Cash/Bank, Kredit Guest Ledger (AR).
// (Tidak perlu jurnal terpisah saat AR invoice DIBUAT — sudah otomatis tercakup dalam
// posting revenue harian Night Audit, karena City Ledger sejak awal memang bagian dari
// saldo Guest Ledger/AR yang sama.)
export async function postArPaymentToGL(supabase: any, opts: { amount: number; method: string; date: string; description: string; postedBy: string | null }) {
  const debitAccount = await getAccountId(supabase, cashOrBankCode(opts.method));
  const creditAccount = await getAccountId(supabase, GL_CODE.GUEST_AR);
  const ref = `AR-PAY-${Date.now()}`;

  await supabase.from('gl_entries').insert([
    { entry_date: opts.date, gl_account_id: debitAccount, debit: opts.amount, credit: 0, description: opts.description, source_ref: ref, posted_by: opts.postedBy },
    { entry_date: opts.date, gl_account_id: creditAccount, debit: 0, credit: opts.amount, description: opts.description, source_ref: ref, posted_by: opts.postedBy }
  ]);
}

// Dipanggil saat Night Audit ditutup untuk suatu tanggal — mem-batch semua folio_items
// hari itu jadi satu jurnal: Debit Guest Ledger (AR) untuk total, Kredit tiap akun Revenue
// sesuai kategori. Idempotent: posting ulang untuk tanggal yang sama akan menghapus dulu
// jurnal lama dengan source_ref yang sama sebelum menulis ulang.
const CATEGORY_TO_GL_CODE: Record<string, string> = {
  room: '4000',
  food: '4100',
  beverage: '4100',
  fb_sundry: '4100',
  other_sundry: '4200'
};

export async function postNightAuditRevenueToGL(supabase: any, date: string, postedBy: string | null) {
  const sourceRef = `NIGHT-AUDIT-${date}`;

  // Idempotency: bersihkan posting lama untuk tanggal ini sebelum menulis ulang
  await supabase.from('gl_entries').delete().eq('source_ref', sourceRef);

  const { data: folioRows } = await supabase
    .from('folio_items')
    .select('amount, service_amount, tax_amount, revenue_accounts(category)')
    .eq('transaction_date', date);

  if (!folioRows || folioRows.length === 0) {
    return { posted: false, total: 0 };
  }

  const byCategory: Record<string, number> = {};
  let grandTotal = 0;
  for (const r of folioRows) {
    const cat = (r as any).revenue_accounts?.category ?? 'other_sundry';
    const gross = Number(r.amount) + Number(r.service_amount) + Number(r.tax_amount);
    byCategory[cat] = (byCategory[cat] || 0) + gross;
    grandTotal += gross;
  }

  const debitAccount = await getAccountId(supabase, GL_CODE.GUEST_AR);
  const entries: any[] = [
    {
      entry_date: date,
      gl_account_id: debitAccount,
      debit: grandTotal,
      credit: 0,
      description: `Revenue harian ${date} (auto Night Audit)`,
      source_ref: sourceRef,
      posted_by: postedBy
    }
  ];

  // Gabungkan kategori yang mengarah ke kode GL yang sama (food/beverage/fb_sundry -> 4100)
  const byGlCode: Record<string, number> = {};
  for (const [cat, amount] of Object.entries(byCategory)) {
    const code = CATEGORY_TO_GL_CODE[cat] ?? '4200';
    byGlCode[code] = (byGlCode[code] || 0) + amount;
  }

  for (const [code, amount] of Object.entries(byGlCode)) {
    const creditAccount = await getAccountId(supabase, code);
    entries.push({
      entry_date: date,
      gl_account_id: creditAccount,
      debit: 0,
      credit: amount,
      description: `Revenue harian ${date} (auto Night Audit)`,
      source_ref: sourceRef,
      posted_by: postedBy
    });
  }

  await supabase.from('gl_entries').insert(entries);
  return { posted: true, total: grandTotal };
}
