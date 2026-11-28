import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import Link from 'next/link';
import {
  createAccount, updateAccount, deleteAccount,
  postJournalEntry, updateJournalLine, deleteJournalLine
} from './actions';

export default async function GLPage() {
  const profile = await getProfile();
  const supabase = createClient();

  const { data: accounts } = await supabase.from('gl_accounts').select('*').order('code');
  const { data: entries } = await supabase
    .from('gl_entries')
    .select('*, gl_accounts(code, name)')
    .order('entry_date', { ascending: false })
    .limit(60);

  const { data: allEntries } = await supabase.from('gl_entries').select('gl_account_id, debit, credit');
  const balanceMap = new Map<string, { debit: number; credit: number }>();
  for (const e of allEntries ?? []) {
    const cur = balanceMap.get(e.gl_account_id) ?? { debit: 0, credit: 0 };
    cur.debit += Number(e.debit);
    cur.credit += Number(e.credit);
    balanceMap.set(e.gl_account_id, cur);
  }

  const typeIcon: Record<string, string> = {
    asset: '🏦', liability: '📌', equity: '👑', revenue: '💰', expense: '🧾'
  };
  const typeLabel: Record<string, string> = {
    asset: 'Aset', liability: 'Liabilitas', equity: 'Ekuitas', revenue: 'Pendapatan', expense: 'Beban'
  };

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'finance'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="font-display text-2xl text-ink">📊 General Ledger</h1>
            <p className="text-slate text-sm">Kode perkiraan, jurnal, dan laporan keuangan</p>
          </div>
          <div className="flex gap-2">
            <Link href="/gl/laba-rugi" className="bg-white border border-line text-ink text-sm px-4 py-2 rounded font-semibold">
              📈 Laba Rugi
            </Link>
            <Link href="/gl/neraca" className="bg-white border border-line text-ink text-sm px-4 py-2 rounded font-semibold">
              ⚖️ Neraca
            </Link>
          </div>
        </div>

        {/* CHART OF ACCOUNTS */}
        <div className="bg-white rounded-lg border border-line overflow-hidden mb-6">
          <div className="px-4 py-3 font-semibold text-sm text-ink bg-mist flex justify-between items-center">
            <span>Kode Perkiraan Standar (Chart of Accounts)</span>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs uppercase text-slate">
                <th className="text-left px-4 py-2">Kode</th>
                <th className="text-left px-4 py-2">Nama Akun</th>
                <th className="text-left px-4 py-2">Tipe</th>
                <th className="text-right px-4 py-2">Debit</th>
                <th className="text-right px-4 py-2">Kredit</th>
                <th className="text-right px-4 py-2">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {accounts?.map((a: any) => {
                const bal = balanceMap.get(a.id) ?? { debit: 0, credit: 0 };
                return (
                  <tr key={a.id} className="border-t border-line">
                    <td className="px-4 py-2">
                      <details>
                        <summary className="cursor-pointer list-none">
                          {typeIcon[a.account_type]} {a.code}
                        </summary>
                        <form action={updateAccount.bind(null, a.id)} className="mt-2 space-y-1 bg-mist p-2 rounded w-56">
                          <input name="code" defaultValue={a.code} className="w-full border border-line rounded px-2 py-1 text-xs" />
                          <input name="name" defaultValue={a.name} className="w-full border border-line rounded px-2 py-1 text-xs" />
                          <select name="account_type" defaultValue={a.account_type} className="w-full border border-line rounded px-2 py-1 text-xs">
                            <option value="asset">Aset</option>
                            <option value="liability">Liabilitas</option>
                            <option value="equity">Ekuitas</option>
                            <option value="revenue">Pendapatan</option>
                            <option value="expense">Beban</option>
                          </select>
                          <div className="flex gap-1">
                            <button className="text-xs bg-ink text-white px-2 py-1 rounded font-semibold">Simpan</button>
                          </div>
                        </form>
                        <form action={deleteAccount.bind(null, a.id)} className="mt-1">
                          <button className="text-xs text-bad underline">Hapus akun</button>
                        </form>
                      </details>
                    </td>
                    <td className="px-4 py-2">{a.name}</td>
                    <td className="px-4 py-2 text-xs">{typeLabel[a.account_type]}</td>
                    <td className="px-4 py-2 text-right">{bal.debit ? `Rp ${bal.debit.toLocaleString('id-ID')}` : '—'}</td>
                    <td className="px-4 py-2 text-right">{bal.credit ? `Rp ${bal.credit.toLocaleString('id-ID')}` : '—'}</td>
                    <td></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <form action={createAccount} className="flex gap-2 px-4 py-3 bg-mist">
            <input name="code" placeholder="Kode (mis. 1030)" required className="border border-line rounded px-2 py-1.5 text-sm w-32" />
            <input name="name" placeholder="Nama akun baru" required className="border border-line rounded px-2 py-1.5 text-sm flex-1" />
            <select name="account_type" required className="border border-line rounded px-2 py-1.5 text-sm">
              <option value="asset">Aset</option>
              <option value="liability">Liabilitas</option>
              <option value="equity">Ekuitas</option>
              <option value="revenue">Pendapatan</option>
              <option value="expense">Beban</option>
            </select>
            <button className="bg-ink text-white text-sm px-4 py-1.5 rounded font-semibold">+ Tambah Akun</button>
          </form>
        </div>

        {/* JOURNAL ENTRY FORM */}
        <div className="bg-white rounded-lg border border-line p-5 mb-6 max-w-xl">
          <h2 className="font-semibold text-ink mb-3 text-sm">+ Jurnal Baru</h2>
          <form action={postJournalEntry} className="grid grid-cols-2 gap-3">
            <input type="date" name="entry_date" required defaultValue={new Date().toISOString().slice(0,10)} className="col-span-2 border border-line rounded px-2 py-1.5 text-sm" />
            <input name="description" placeholder="Keterangan" required className="col-span-2 border border-line rounded px-2 py-1.5 text-sm" />
            <div>
              <label className="block text-xs text-slate mb-1">Akun Debit</label>
              <select name="debit_account_id" required className="w-full border border-line rounded px-2 py-1.5 text-sm">
                {accounts?.map((a: any) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate mb-1">Akun Kredit</label>
              <select name="credit_account_id" required className="w-full border border-line rounded px-2 py-1.5 text-sm">
                {accounts?.map((a: any) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
              </select>
            </div>
            <input type="number" name="amount" placeholder="Jumlah (Rp)" required className="border border-line rounded px-2 py-1.5 text-sm" />
            <input name="source_ref" placeholder="Referensi (opsional)" className="border border-line rounded px-2 py-1.5 text-sm" />
            <button className="col-span-2 bg-ink text-white text-sm px-3 py-1.5 rounded font-semibold">Posting Jurnal</button>
          </form>
        </div>

        {/* JOURNAL LIST WITH EDIT/DELETE */}
        <div className="bg-white rounded-lg border border-line overflow-hidden">
          <div className="px-4 py-3 font-semibold text-sm text-ink bg-mist">Jurnal Terbaru (klik baris untuk edit/hapus)</div>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs uppercase text-slate">
                <th className="text-left px-4 py-2">Tanggal</th>
                <th className="text-left px-4 py-2">Akun</th>
                <th className="text-left px-4 py-2">Keterangan</th>
                <th className="text-right px-4 py-2">Debit</th>
                <th className="text-right px-4 py-2">Kredit</th>
              </tr>
            </thead>
            <tbody>
              {entries?.map((e: any) => (
                <tr key={e.id} className="border-t border-line align-top">
                  <td className="px-4 py-2">
                    <details>
                      <summary className="cursor-pointer list-none">{e.entry_date}</summary>
                      <form action={updateJournalLine.bind(null, e.id)} className="mt-2 space-y-1 bg-mist p-2 rounded w-64">
                        <input type="date" name="entry_date" defaultValue={e.entry_date} className="w-full border border-line rounded px-2 py-1 text-xs" />
                        <input name="description" defaultValue={e.description} className="w-full border border-line rounded px-2 py-1 text-xs" />
                        <div className="flex gap-1">
                          <input type="number" name="debit" defaultValue={e.debit} placeholder="Debit" className="w-1/2 border border-line rounded px-2 py-1 text-xs" />
                          <input type="number" name="credit" defaultValue={e.credit} placeholder="Kredit" className="w-1/2 border border-line rounded px-2 py-1 text-xs" />
                        </div>
                        <button className="text-xs bg-ink text-white px-2 py-1 rounded font-semibold">Simpan</button>
                      </form>
                      <form action={deleteJournalLine.bind(null, e.id)} className="mt-1">
                        <button className="text-xs text-bad underline">Hapus baris ini</button>
                      </form>
                    </details>
                  </td>
                  <td className="px-4 py-2">{e.gl_accounts?.code} — {e.gl_accounts?.name}</td>
                  <td className="px-4 py-2">{e.description}</td>
                  <td className="px-4 py-2 text-right">{e.debit ? `Rp ${Number(e.debit).toLocaleString('id-ID')}` : ''}</td>
                  <td className="px-4 py-2 text-right">{e.credit ? `Rp ${Number(e.credit).toLocaleString('id-ID')}` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
