import { getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import { getPool } from '@/lib/db/pool';
import { ASSIGNABLE_ROLES, ROLE_LABEL, ROUTE_ACCESS } from '@/lib/access';
import { createStaff, changeStaffRole, resetStaffPassword } from './actions';

export default async function PenggunaPage() {
  const profile: any = await getProfile();

  const { rows } = await getPool().query(
    `select p.id, p.full_name, p.role, u.email
       from profiles p join auth.users u on u.id = p.id
      where $1::uuid is null or p.property_id = (select property_id from profiles where id = $1::uuid)
      order by p.created_at`,
    [/^[0-9a-f-]{36}$/i.test(profile?.id ?? '') ? profile.id : null]
  );

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'admin'} fullName={profile?.full_name ?? ''} property={profile?.properties ?? null} />
      <main className="flex-1 p-8 max-w-4xl">
        <h1 className="font-display text-2xl text-ink mb-1">🔐 Manajemen Pengguna</h1>
        <p className="text-slate text-sm mb-6">
          Owner, General Manager, dan Admin memiliki <strong>full akses</strong>. Role lain hanya bisa membuka menu departemennya.
        </p>

        <div className="bg-white rounded-lg border border-line p-5 mb-6">
          <h2 className="font-semibold text-ink text-sm mb-3">+ Tambah Pengguna</h2>
          <form action={createStaff} className="grid grid-cols-2 gap-3">
            <input name="full_name" placeholder="Nama lengkap" required maxLength={120} className="border border-line rounded px-2 py-1.5 text-sm" />
            <input type="email" name="email" placeholder="Email" required className="border border-line rounded px-2 py-1.5 text-sm" />
            <input type="password" name="password" placeholder="Password (min. 6 karakter)" required minLength={6} className="border border-line rounded px-2 py-1.5 text-sm" />
            <select name="role" required defaultValue="front_office" className="border border-line rounded px-2 py-1.5 text-sm">
              {ASSIGNABLE_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
            </select>
            <button className="bg-ink text-white text-sm px-4 py-2 rounded font-semibold w-fit">Simpan Pengguna</button>
          </form>
        </div>

        <div className="bg-white rounded-lg border border-line overflow-x-auto mb-6">
          <div className="px-4 py-3 font-semibold text-sm text-ink bg-mist">Daftar Pengguna ({rows.length})</div>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs uppercase text-slate">
                <th className="text-left px-4 py-2">Nama / Email</th>
                <th className="text-left px-4 py-2">Role (akses)</th>
                <th className="text-left px-4 py-2">Reset Password</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((u: any) => (
                <tr key={u.id} className="border-t border-line align-top">
                  <td className="px-4 py-2">
                    <div className="font-medium text-ink">{u.full_name}</div>
                    <div className="text-xs text-slate">{u.email}</div>
                  </td>
                  <td className="px-4 py-2">
                    <form action={changeStaffRole.bind(null, u.id)} className="flex gap-2">
                      <select name="role" defaultValue={u.role} className="border border-line rounded px-2 py-1 text-sm">
                        {ASSIGNABLE_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                      </select>
                      <button className="text-xs font-semibold border border-line rounded px-2 py-1">Simpan</button>
                    </form>
                  </td>
                  <td className="px-4 py-2">
                    <form action={resetStaffPassword.bind(null, u.id)} className="flex gap-2">
                      <input type="password" name="password" placeholder="Password baru" minLength={6} required className="border border-line rounded px-2 py-1 text-sm w-36" />
                      <button className="text-xs font-semibold border border-line rounded px-2 py-1">Ganti</button>
                    </form>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={3} className="px-4 py-6 text-center text-slate text-xs">Belum ada pengguna.</td></tr>}
            </tbody>
          </table>
        </div>

        <div className="bg-mist rounded-lg border border-line p-4 text-xs text-slate">
          <div className="font-semibold text-ink mb-2">Hak akses per departemen</div>
          <ul className="space-y-1">
            {ROUTE_ACCESS.filter((r) => r.roles.length > 0).map((r) => (
              <li key={r.prefix}><code>{r.prefix}</code> → {r.roles.map((x) => ROLE_LABEL[x]).join(', ')}</li>
            ))}
            <li><code>/rooms, /setup, /pengguna</code> → hanya Owner / GM / Admin</li>
          </ul>
        </div>
      </main>
    </div>
  );
}
