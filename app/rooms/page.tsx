import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import { createRoomType, updateRoomType, deleteRoomType, createRoom, createSpecialRate, deleteSpecialRate } from './actions';

function rp(n: any) {
  return `Rp ${Number(n ?? 0).toLocaleString('id-ID')}`;
}

export default async function RoomsPage({ searchParams }: { searchParams: { edit?: string; tab?: string } }) {
  const profile = await getProfile();
  const supabase = createClient();

  const { data: roomTypes } = await supabase.from('room_types').select('*').order('name');
  const { data: rooms } = await supabase
    .from('rooms')
    .select('*, room_types(name)')
    .order('room_number');
  const { data: specialRates } = await supabase
    .from('special_rates')
    .select('*, room_types(name), ar_accounts(company_name)')
    .order('created_at', { ascending: false });
  const { data: arAccounts } = await supabase.from('ar_accounts').select('id, company_name').order('company_name');

  const editing = searchParams?.edit ? roomTypes?.find((t: any) => t.id === searchParams.edit) : null;
  const tab = searchParams?.tab === 'special' ? 'special' : 'walkin';

  const boundUpdate = editing ? updateRoomType.bind(null, editing.id) : null;

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'admin'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-5xl">
        <h1 className="font-display text-2xl text-ink mb-1">Master Kamar & Setup Room Rate</h1>
        <p className="text-slate text-sm mb-6">Kelola tipe kamar, rate per okupansi, service/tax, breakfast charge, dan special rate</p>

        {/* TABS: Walkin & Publish Rate vs Special Rate */}
        <div className="flex gap-2 mb-6 border-b border-line">
          <a href="/rooms?tab=walkin" className={`px-4 py-2 text-sm font-semibold border-b-2 ${tab === 'walkin' ? 'border-ink text-ink' : 'border-transparent text-slate'}`}>
            Walkin & Publish Rate
          </a>
          <a href="/rooms?tab=special" className={`px-4 py-2 text-sm font-semibold border-b-2 ${tab === 'special' ? 'border-ink text-ink' : 'border-transparent text-slate'}`}>
            Special Rate
          </a>
        </div>

        {tab === 'walkin' && (
          <>
            {/* DAFTAR TIPE KAMAR */}
            <div className="bg-white rounded-lg border border-line p-5 mb-6">
              <h2 className="font-semibold text-ink mb-3">Tipe Kamar ({roomTypes?.length ?? 0})</h2>
              <div className="overflow-x-auto mb-2">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-slate border-b border-line">
                      <th className="py-2 pr-3">Rate Code</th>
                      <th className="py-2 pr-3">Room Type</th>
                      <th className="py-2 pr-3">Single (Wd/We)</th>
                      <th className="py-2 pr-3">Double (Wd/We)</th>
                      <th className="py-2 pr-3">Twin (Wd/We)</th>
                      <th className="py-2 pr-3">Triple (Wd/We)</th>
                      <th className="py-2 pr-3">Service%</th>
                      <th className="py-2 pr-3">Tax%</th>
                      <th className="py-2 pr-3">Breakfast</th>
                      <th className="py-2 pr-3"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {roomTypes?.map((t: any) => (
                      <tr key={t.id}>
                        <td className="py-2 pr-3">{t.rate_code}</td>
                        <td className="py-2 pr-3 font-medium">{t.name}</td>
                        <td className="py-2 pr-3">{rp(t.single_rate_weekday)} / {rp(t.single_rate_weekend)}</td>
                        <td className="py-2 pr-3">{rp(t.double_rate_weekday)} / {rp(t.double_rate_weekend)}</td>
                        <td className="py-2 pr-3">{rp(t.twin_rate_weekday)} / {rp(t.twin_rate_weekend)}</td>
                        <td className="py-2 pr-3">{rp(t.triple_rate_weekday)} / {rp(t.triple_rate_weekend)}</td>
                        <td className="py-2 pr-3">{t.service_percent}%</td>
                        <td className="py-2 pr-3">{t.tax_percent}%</td>
                        <td className="py-2 pr-3">{rp(t.breakfast_charge)}</td>
                        <td className="py-2 pr-3 whitespace-nowrap">
                          <a href={`/rooms?edit=${t.id}`} className="text-brass font-semibold mr-3">Edit</a>
                          <form action={deleteRoomType.bind(null, t.id)} className="inline">
                            <button className="text-red-600 font-semibold">Hapus</button>
                          </form>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* FORM TAMBAH/EDIT TIPE KAMAR */}
            <div className="bg-white rounded-lg border border-line p-5 mb-6">
              <h2 className="font-semibold text-ink mb-3">{editing ? `✏️ Edit Tipe Kamar: ${editing.name}` : '+ Tambah Tipe Kamar'}</h2>
              <form action={editing ? (boundUpdate as any) : createRoomType} className="space-y-4">
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs text-slate">Rate Code</label>
                    <input name="rate_code" defaultValue={editing?.rate_code ?? ''} required className="w-full border border-line rounded px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="text-xs text-slate">Room Type</label>
                    <input name="name" placeholder="Deluxe, Suite..." defaultValue={editing?.name ?? ''} required className="w-full border border-line rounded px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="text-xs text-slate">Breakfast Charge (Rp)</label>
                    <input name="breakfast_charge" type="number" defaultValue={editing?.breakfast_charge ?? 0} className="w-full border border-line rounded px-3 py-2 text-sm" />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-slate">Service %</label>
                    <input name="service_percent" type="number" step="0.01" defaultValue={editing?.service_percent ?? 10} className="w-full border border-line rounded px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="text-xs text-slate">Tax %</label>
                    <input name="tax_percent" type="number" step="0.01" defaultValue={editing?.tax_percent ?? 11} className="w-full border border-line rounded px-3 py-2 text-sm" />
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-3 text-center text-xs font-semibold text-slate">
                  <div></div><div>Weekday</div><div>Weekend</div><div></div>
                </div>
                {[
                  { key: 'single', label: 'Single Bed' },
                  { key: 'double', label: 'Double Bed' },
                  { key: 'twin', label: 'Twin Bed' },
                  { key: 'triple', label: 'Triple Bed' }
                ].map((occ) => (
                  <div key={occ.key} className="grid grid-cols-3 gap-3 items-center">
                    <label className="text-sm font-medium text-ink">{occ.label}</label>
                    <input
                      name={`${occ.key}_rate_weekday`}
                      type="number"
                      placeholder="Rate Weekday"
                      defaultValue={editing?.[`${occ.key}_rate_weekday`] ?? ''}
                      className="w-full border border-line rounded px-3 py-2 text-sm"
                    />
                    <input
                      name={`${occ.key}_rate_weekend`}
                      type="number"
                      placeholder="Rate Weekend"
                      defaultValue={editing?.[`${occ.key}_rate_weekend`] ?? ''}
                      className="w-full border border-line rounded px-3 py-2 text-sm"
                    />
                  </div>
                ))}

                <textarea name="description" placeholder="Deskripsi (opsional)" defaultValue={editing?.description ?? ''} rows={2} className="w-full border border-line rounded px-3 py-2 text-sm" />

                <div className="flex gap-2">
                  <button className="bg-ink text-white text-sm px-4 py-2 rounded font-semibold">{editing ? 'Simpan Perubahan' : '+ Tambah Tipe'}</button>
                  {editing && <a href="/rooms" className="text-sm px-4 py-2 rounded font-semibold border border-line">Batal</a>}
                </div>
              </form>
            </div>

            {/* DAFTAR KAMAR */}
            <div className="bg-white rounded-lg border border-line p-5">
              <h2 className="font-semibold text-ink mb-3">Daftar Kamar ({rooms?.length ?? 0})</h2>
              <ul className="text-sm divide-y divide-line mb-4 max-h-64 overflow-y-auto">
                {rooms?.map((r: any) => (
                  <li key={r.id} className="py-2 flex justify-between">
                    <span>{r.room_number} — {r.room_types?.name}</span>
                    <span className="text-slate">Lt {r.floor}</span>
                  </li>
                ))}
              </ul>
              <form action={createRoom} className="space-y-2">
                <input name="room_number" placeholder="Nomor kamar" required className="w-full border border-line rounded px-3 py-2 text-sm" />
                <select name="room_type_id" required className="w-full border border-line rounded px-3 py-2 text-sm">
                  {roomTypes?.map((t: any) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
                <input name="floor" placeholder="Lantai" className="w-full border border-line rounded px-3 py-2 text-sm" />
                <button className="bg-ink text-white text-sm px-4 py-2 rounded font-semibold">+ Tambah Kamar</button>
              </form>
            </div>
          </>
        )}

        {tab === 'special' && (
          <>
            <div className="bg-white rounded-lg border border-line p-5 mb-6">
              <h2 className="font-semibold text-ink mb-3">Special Rate ({specialRates?.length ?? 0})</h2>
              <p className="text-xs text-slate mb-3">Rate khusus untuk perusahaan/travel agent tertentu, terpisah dari Walkin & Publish Rate.</p>
              <div className="overflow-x-auto mb-2">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-slate border-b border-line">
                      <th className="py-2 pr-3">Nama Rate</th>
                      <th className="py-2 pr-3">Room Type</th>
                      <th className="py-2 pr-3">Perusahaan (AR)</th>
                      <th className="py-2 pr-3">Rate Wd/We</th>
                      <th className="py-2 pr-3">Service/Tax%</th>
                      <th className="py-2 pr-3">Berlaku</th>
                      <th className="py-2 pr-3"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {specialRates?.map((s: any) => (
                      <tr key={s.id}>
                        <td className="py-2 pr-3 font-medium">{s.rate_name}</td>
                        <td className="py-2 pr-3">{s.room_types?.name}</td>
                        <td className="py-2 pr-3">{s.ar_accounts?.company_name ?? '—'}</td>
                        <td className="py-2 pr-3">{rp(s.rate_weekday)} / {rp(s.rate_weekend)}</td>
                        <td className="py-2 pr-3">{s.service_percent}% / {s.tax_percent}%</td>
                        <td className="py-2 pr-3">{s.valid_from ?? '—'} s/d {s.valid_until ?? '—'}</td>
                        <td className="py-2 pr-3">
                          <form action={deleteSpecialRate.bind(null, s.id)}>
                            <button className="text-red-600 font-semibold">Hapus</button>
                          </form>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white rounded-lg border border-line p-5">
              <h2 className="font-semibold text-ink mb-3">+ Tambah Special Rate</h2>
              <form action={createSpecialRate} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-slate">Nama Rate</label>
                    <input name="rate_name" placeholder="Corporate ABC, Agoda, dll" required className="w-full border border-line rounded px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="text-xs text-slate">Room Type</label>
                    <select name="room_type_id" required className="w-full border border-line rounded px-3 py-2 text-sm">
                      {roomTypes?.map((t: any) => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="text-xs text-slate">Perusahaan (opsional, dari Data AR)</label>
                  <select name="ar_account_id" className="w-full border border-line rounded px-3 py-2 text-sm">
                    <option value="">— Tidak terikat perusahaan tertentu —</option>
                    {arAccounts?.map((a: any) => (
                      <option key={a.id} value={a.id}>{a.company_name}</option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-4 gap-3">
                  <div>
                    <label className="text-xs text-slate">Rate Weekday</label>
                    <input name="rate_weekday" type="number" required className="w-full border border-line rounded px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="text-xs text-slate">Rate Weekend</label>
                    <input name="rate_weekend" type="number" className="w-full border border-line rounded px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="text-xs text-slate">Service %</label>
                    <input name="service_percent" type="number" step="0.01" defaultValue={10} className="w-full border border-line rounded px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="text-xs text-slate">Tax %</label>
                    <input name="tax_percent" type="number" step="0.01" defaultValue={11} className="w-full border border-line rounded px-3 py-2 text-sm" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-slate">Berlaku Dari</label>
                    <input name="valid_from" type="date" className="w-full border border-line rounded px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="text-xs text-slate">Berlaku Sampai</label>
                    <input name="valid_until" type="date" className="w-full border border-line rounded px-3 py-2 text-sm" />
                  </div>
                </div>
                <button className="bg-ink text-white text-sm px-4 py-2 rounded font-semibold">+ Tambah Special Rate</button>
              </form>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
