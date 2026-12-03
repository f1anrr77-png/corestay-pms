import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import Link from 'next/link';
import { postCharge, changeRoom, transferBillItems, splitBillItems, checkOutWithPrint, checkOutToCityLedgerWithPrint, correctFolioItem, voidFolioItem } from '../actions';
import { recordPayment } from '@/app/shifts/actions';

export default async function FolioPage({ params }: { params: { reservationId: string } }) {
  const profile = await getProfile();
  const supabase = createClient();
  const reservationId = params.reservationId;

  // PERF FIX: these 8 queries are independent of each other (none needs another's
  // result), but were previously awaited one-by-one in sequence — each round-trip
  // waiting for the last to finish. That's the main reason the Folio/Billing page
  // (the most-used menu) felt slow to open. Running them with Promise.all fires
  // all 8 requests at once, so total wait time ≈ the slowest single query instead
  // of the sum of all 8.
  const [
    { data: reservation },
    { data: items },
    { data: payments },
    { data: accounts },
    { data: openShifts },
    { data: availableRooms },
    { data: otherInHouse },
    { data: arAccounts }
  ] = await Promise.all([
    supabase
      .from('reservations')
      .select('*, guests(full_name, phone, email, id_type, id_number, nationality, address, city_country, profession, birth_date), rooms(id, room_number, room_types(name, base_rate, weekend_rate))')
      .eq('id', reservationId)
      .single(),
    supabase
      .from('folio_items')
      .select('*, revenue_accounts(name, department)')
      .eq('reservation_id', reservationId)
      .order('created_at'),
    supabase
      .from('payments')
      .select('*')
      .eq('reservation_id', reservationId)
      .order('created_at'),
    supabase
      .from('revenue_accounts')
      .select('id, name, department')
      .order('sort_order'),
    supabase.from('shifts').select('id, shift_name').eq('status', 'open'),
    supabase
      .from('rooms')
      .select('id, room_number, room_types(name)')
      .in('status', ['vacant_clean', 'inspected'])
      .order('room_number'),
    supabase
      .from('reservations')
      .select('id, guests(full_name), rooms(room_number)')
      .eq('status', 'checked_in')
      .neq('id', reservationId),
    supabase.from('ar_accounts').select('id, company_name').order('company_name')
  ]);

  const totalGross = items?.reduce((s, i) => s + Number(i.amount), 0) ?? 0;
  const totalService = items?.reduce((s, i) => s + Number(i.service_amount), 0) ?? 0;
  const totalTax = items?.reduce((s, i) => s + Number(i.tax_amount), 0) ?? 0;
  const grandTotal = totalGross + totalService + totalTax;
  const totalPaid = payments?.reduce((s, p) => s + Number(p.amount), 0) ?? 0;
  const balanceDue = grandTotal - totalPaid;

  const methodLabel: Record<string, string> = {
    cash: 'Cash 💵', card: 'Kartu 💳', bank_transfer: 'Transfer 🏦', city_ledger: 'City Ledger 📇', ewallet: 'E-Wallet 📱', qris: 'QRIS 📷'
  };

  const isCheckedIn = reservation?.status === 'checked_in';

  const lengthOfStay = reservation
    ? Math.max(1, Math.round((new Date(reservation.check_out_date).getTime() - new Date(reservation.check_in_date).getTime()) / 86400000))
    : 0;

  // TYPE FIX: sebelumnya billGroups bertipe unknown[] sehingga `key={g}` gagal compile.
  // Sekarang dipaksa menjadi number[] dan diurutkan secara numerik (bukan alfabet).
  const billGroups: number[] = [];
  ((items ?? []) as any[]).forEach((i: any) => {
    const g = Number(i.bill_group ?? 1);
    if (!billGroups.includes(g)) billGroups.push(g);
  });
  billGroups.sort((a, b) => a - b);

  const svcRate = items && items.length ? (totalService / (totalGross || 1)) * 100 : 0;
  const taxRate = items && items.length ? (totalTax / ((totalGross + totalService) || 1)) * 100 : 0;
  const weekdayRateAll = Number(reservation?.rooms?.room_types?.base_rate ?? reservation?.room_rate ?? 0);
  const weekendRateAll = Number(reservation?.rooms?.room_types?.weekend_rate ?? weekdayRateAll);

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'front_office'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8 max-w-4xl">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="font-display text-xl text-ink tracking-wide">🧾 MASTER GUEST BILL</h1>
            <div className="text-xs text-slate">Register No: <span className="font-mono font-semibold text-ink">{reservation?.register_no ?? reservationId.slice(0, 8).toUpperCase()}</span></div>
          </div>
          <Link href={`/billing/${reservationId}/print`} className="text-sm font-semibold border border-line rounded px-3 py-1.5 text-ink">
            🖨️ Print Preview / PDF
          </Link>
        </div>

        {/* MASTER GUEST BILL CARD — mirrors the reference registration screen */}
        <div className="bg-white rounded-lg border-2 border-ink overflow-hidden mb-6">
          <div className="grid grid-cols-2 gap-x-8 p-5 text-sm">
            {/* LEFT: Identity */}
            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-2 items-center">
                <span className="text-slate col-span-1">Name</span>
                <span className="col-span-2 font-semibold text-ink bg-mist rounded px-2 py-1">{reservation?.guests?.full_name || '—'}</span>
              </div>
              <div className="grid grid-cols-3 gap-2 items-center">
                <span className="text-slate">Address</span>
                <span className="col-span-2 bg-mist rounded px-2 py-1">{reservation?.guests?.address || '—'}</span>
              </div>
              <div className="grid grid-cols-3 gap-2 items-center">
                <span className="text-slate">City/Country</span>
                <span className="col-span-2 bg-mist rounded px-2 py-1">{reservation?.guests?.city_country || '—'}</span>
              </div>
              <div className="grid grid-cols-3 gap-2 items-center">
                <span className="text-slate">Nationality</span>
                <span className="col-span-2 bg-mist rounded px-2 py-1">{reservation?.guests?.nationality || '—'}</span>
              </div>
              <div className="grid grid-cols-3 gap-2 items-center">
                <span className="text-slate">Profession</span>
                <span className="col-span-2 bg-mist rounded px-2 py-1">{reservation?.guests?.profession || '—'}</span>
              </div>
              <div className="grid grid-cols-3 gap-2 items-center">
                <span className="text-slate">Identity Card</span>
                <span className="bg-mist rounded px-2 py-1">{reservation?.guests?.id_type || <span className="text-bad text-xs">Belum diisi</span>}</span>
                <span className="bg-mist rounded px-2 py-1">{reservation?.guests?.id_number || ''}</span>
              </div>
              <div className="grid grid-cols-3 gap-2 items-center">
                <span className="text-slate">Birth</span>
                <span className="col-span-2 bg-mist rounded px-2 py-1">{reservation?.guests?.birth_date || '—'}</span>
              </div>
            </div>

            {/* RIGHT: Visit info */}
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2 items-center">
                <span className="text-slate">Purpose of Visit</span>
                <span className="bg-mist rounded px-2 py-1">{reservation?.purpose_of_visit || '—'}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 items-center">
                <span className="text-slate">Length of Stay</span>
                <span className="bg-mist rounded px-2 py-1 font-semibold">{lengthOfStay} Night/s</span>
              </div>
              <div className="grid grid-cols-2 gap-2 items-center">
                <span className="text-slate">Arrival</span>
                <span className="bg-mist rounded px-2 py-1">{reservation?.check_in_date}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 items-center">
                <span className="text-slate">Departure</span>
                <span className="bg-mist rounded px-2 py-1">{reservation?.check_out_date}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 items-center">
                <span className="text-slate">Company</span>
                <span className="bg-mist rounded px-2 py-1">{reservation?.company || '—'}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 items-center">
                <span className="text-slate">C/I</span>
                <span className="bg-mist rounded px-2 py-1 font-semibold uppercase">{reservation?.ci_type || 'Domestic'}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 items-center">
                <span className="text-slate">Phone No</span>
                <span className="bg-mist rounded px-2 py-1">{reservation?.guests?.phone || '—'}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 items-center">
                <span className="text-slate">Email</span>
                <span className="bg-mist rounded px-2 py-1">{reservation?.guests?.email || '—'}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-slate">Cash Transaction</span>
                <span className={`w-4 h-4 border border-ink rounded-sm inline-block ${reservation?.cash_transaction ? 'bg-ink' : 'bg-white'}`} />
              </div>
            </div>
          </div>

          {/* ROOM / RATE BOX + CODE/CHARGE/BALANCE */}
          <div className="grid grid-cols-2 gap-6 bg-[#dcd3b8] p-5 text-sm">
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <span className="font-semibold">Room No</span>
                <span className="bg-white rounded px-2 py-1 font-semibold">{reservation?.rooms?.room_number} - {reservation?.rooms?.room_types?.name?.toUpperCase()}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <span className="font-semibold">Extra Bed</span>
                <span>{reservation?.extra_bed || 0} — Rp {Number(reservation?.extra_bed_charge || 0).toLocaleString('id-ID')}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <span className="font-semibold">Pax/Persons</span>
                <span className="bg-white rounded px-2 py-1">{reservation?.adults + (reservation?.children || 0)}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <span className="font-semibold">Rate Type</span>
                <span className="bg-white rounded px-2 py-1 uppercase">{(reservation?.booking_code_type || 'Walk In').replace(' ', '')}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <span className="font-semibold">Breakfast</span>
                <span>{reservation?.breakfast_included ? 'YES' : 'NO'}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <span className="font-semibold">Discount</span>
                <span className="bg-white rounded px-2 py-1">{reservation?.discount_percent || 0} %</span>
              </div>

              <table className="w-full text-xs mt-2">
                <thead>
                  <tr className="text-left">
                    <th></th><th className="text-red-700">RATE WEEKDAY</th><th className="text-blue-700">RATE WEEKEND</th>
                  </tr>
                </thead>
                <tbody>
                  <tr><td>Rate Rp.</td><td>{weekdayRateAll.toLocaleString('id-ID')}</td><td>{weekendRateAll.toLocaleString('id-ID')}</td></tr>
                  <tr><td>{svcRate.toFixed(0)}% Service Rp.</td><td colSpan={2}>{totalService.toLocaleString('id-ID')}</td></tr>
                  <tr><td>{taxRate.toFixed(0)}% Tax Rp.</td><td colSpan={2}>{totalTax.toLocaleString('id-ID')}</td></tr>
                  <tr className="font-bold border-t border-ink"><td>Rate ++ Rp.</td><td colSpan={2}>{grandTotal.toLocaleString('id-ID')}</td></tr>
                </tbody>
              </table>
            </div>

            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2 items-center">
                <span className="font-semibold">Code</span>
                <span className="flex gap-3 text-xs">
                  <label className="flex items-center gap-1"><span className={`w-3 h-3 rounded-full border border-ink inline-block ${reservation?.booking_code_type === 'Resv' ? 'bg-ink' : ''}`} />Resv.</label>
                  <label className="flex items-center gap-1"><span className={`w-3 h-3 rounded-full border border-ink inline-block ${(reservation?.booking_code_type || 'Walk In') === 'Walk In' ? 'bg-ink' : ''}`} />Walk In</label>
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <span className="font-semibold">Charge</span>
                <span className="bg-white rounded px-2 py-1">{reservation?.charge_type || 'Personal Account'}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <span className="font-semibold">Remarks</span>
                <span className="bg-white rounded px-2 py-1">{reservation?.remarks || '—'}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-2">
                <span className="font-semibold">Balance Split</span>
                <span>{billGroups.length} &nbsp; Rp {balanceDue.toLocaleString('id-ID')}</span>
              </div>
              <div>
                <span className="font-semibold block mb-1">Bill Split</span>
                <div className="bg-white rounded min-h-[60px] p-2 text-xs space-y-1">
                  {billGroups.map((g: number) => (
                    <div key={g} className="flex justify-between">
                      <span>Bill {g}</span>
                      <span>
                        Rp{' '}
                        {(items ?? [])
                          .filter((i: any) => Number(i.bill_group ?? 1) === g)
                          .reduce(
                            (s: number, i: any) =>
                              s + Number(i.amount) + Number(i.service_amount) + Number(i.tax_amount),
                            0
                          )
                          .toLocaleString('id-ID')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-ink/30">
                <span className="font-bold">Guest Balance :</span>
                <span className={`font-bold ${balanceDue > 0 ? 'text-bad' : 'text-good'}`}>Rp {balanceDue.toLocaleString('id-ID')}</span>
              </div>
            </div>
          </div>

          {/* ACTION BUTTON ROW — matches reference bottom bar */}
          <div className="grid grid-cols-5 gap-2 p-3 bg-mist border-t border-line text-xs">
            <a href="#charges" className="btn-ref">📋 Guest Folio</a>
            <a href="#add-charge" className="btn-ref">📝 Room Post &amp; Corr</a>
            <Link href={`/billing/${reservationId}/print`} className="btn-ref">🖨️ Print Bill</Link>
            <a href="#deposit" className="btn-ref">💰 Deposit</a>
            <a href="#transfer" className="btn-ref">↔️ Transfer Bill</a>
            <a href="#split" className="btn-ref">✂️ Split Bill</a>
            <a href="#changeroom" className="btn-ref">🔄 Change/Move Room</a>
            <a href="#charges" className="btn-ref">🏢 Departemen Sales</a>
            <a href="#deposit" className="btn-ref">💵 Deposit Reservation</a>
            <a href="#charges" className="btn-ref">✏️ Correction C/O</a>
            <a href="#checkout" className="btn-ref btn-ref-highlight">✅ Payment &amp; C/O</a>
          </div>
        </div>

        <style>{`.btn-ref { background:#fff; border:1px solid var(--line,#DDE1E7); border-radius:6px; padding:8px 6px; text-align:center; font-weight:600; color:#1B2430; text-decoration:none; display:block; } .btn-ref:hover { background:#F5F6F8; } .btn-ref-highlight { background:#1B2430; color:#fff; }`}</style>


        <div id="charges" className="bg-white rounded-lg border border-line mb-6">
          <table className="w-full text-sm">
            <thead className="bg-mist text-xs uppercase text-slate">
              <tr>
                <th className="text-left px-4 py-2">Deskripsi</th>
                <th className="text-left px-4 py-2">Departemen</th>
                <th className="text-right px-4 py-2">Jumlah</th>
                <th className="text-right px-4 py-2">Service</th>
                <th className="text-right px-4 py-2">Tax</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {items?.map((i: any) => (
                <tr key={i.id} className="border-t border-line align-top">
                  <td className="px-4 py-2">
                    {i.bill_group > 1 && <span className="text-[10px] font-bold bg-brass text-white px-1.5 py-0.5 rounded mr-1">BILL {i.bill_group}</span>}
                    {i.revenue_accounts?.name}{i.description ? ` — ${i.description}` : ''}
                  </td>
                  <td className="px-4 py-2 text-slate">{i.revenue_accounts?.department}</td>
                  <td className="px-4 py-2 text-right">Rp {Number(i.amount).toLocaleString('id-ID')}</td>
                  <td className="px-4 py-2 text-right">Rp {Number(i.service_amount).toLocaleString('id-ID')}</td>
                  <td className="px-4 py-2 text-right">Rp {Number(i.tax_amount).toLocaleString('id-ID')}</td>
                  <td className="px-2 py-2">
                    <details>
                      <summary className="cursor-pointer list-none text-xs text-slate underline">Koreksi</summary>
                      <form action={correctFolioItem.bind(null, reservationId, i.id)} className="mt-2 space-y-1 bg-mist p-2 rounded w-56">
                        <input type="number" name="qty" defaultValue={i.qty} placeholder="Qty" className="w-full border border-line rounded px-2 py-1 text-xs" />
                        <input type="number" name="amount" defaultValue={i.amount} placeholder="Jumlah" className="w-full border border-line rounded px-2 py-1 text-xs" />
                        <input type="number" name="service_amount" defaultValue={i.service_amount} placeholder="Service" className="w-full border border-line rounded px-2 py-1 text-xs" />
                        <input type="number" name="tax_amount" defaultValue={i.tax_amount} placeholder="Tax" className="w-full border border-line rounded px-2 py-1 text-xs" />
                        <input name="reason" placeholder="Alasan koreksi (wajib)" required className="w-full border border-line rounded px-2 py-1 text-xs" />
                        <button className="text-xs bg-ink text-white px-2 py-1 rounded font-semibold w-full">Simpan Koreksi</button>
                      </form>
                      <form action={voidFolioItem.bind(null, reservationId, i.id)} className="mt-1 flex gap-1">
                        <input name="reason" placeholder="Alasan batal" required className="flex-1 border border-line rounded px-2 py-1 text-xs" />
                        <button className="text-xs text-bad underline whitespace-nowrap">Batalkan</button>
                      </form>
                    </details>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-ink font-semibold">
                <td className="px-4 py-2" colSpan={2}>Total Tagihan</td>
                <td className="px-4 py-2 text-right">Rp {totalGross.toLocaleString('id-ID')}</td>
                <td className="px-4 py-2 text-right">Rp {totalService.toLocaleString('id-ID')}</td>
                <td className="px-4 py-2 text-right">Rp {totalTax.toLocaleString('id-ID')}</td>
                <td></td>
              </tr>
              <tr className="font-bold text-ink">
                <td className="px-4 py-2" colSpan={4}>Grand Total</td>
                <td className="px-4 py-2 text-right">Rp {grandTotal.toLocaleString('id-ID')}</td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* PAYMENTS + BALANCE */}
        <div id="deposit" className="grid grid-cols-3 gap-6 mb-6">
          <div className="bg-white rounded-lg border border-line p-5">
            <h2 className="font-semibold text-ink mb-3 text-sm">Pembayaran Diterima</h2>
            <ul className="text-sm divide-y divide-line mb-2">
              {payments?.map((p: any) => (
                <li key={p.id} className="py-1.5 flex justify-between">
                  <span>{methodLabel[p.method] ?? p.method}</span>
                  <span>Rp {Number(p.amount).toLocaleString('id-ID')}</span>
                </li>
              ))}
              {(!payments || payments.length === 0) && <li className="py-2 text-slate text-xs">Belum ada pembayaran tercatat.</li>}
            </ul>
            <div className="flex justify-between text-sm font-semibold border-t border-line pt-2">
              <span>Total Dibayar</span><span>Rp {totalPaid.toLocaleString('id-ID')}</span>
            </div>
            <div className={`flex justify-between text-base font-bold mt-1 ${balanceDue > 0 ? 'text-bad' : 'text-good'}`}>
              <span>Saldo</span><span>{balanceDue > 0 ? `Rp ${balanceDue.toLocaleString('id-ID')}` : 'Lunas ✓'}</span>
            </div>
          </div>

          <div className="bg-white rounded-lg border border-line p-5">
            <h2 className="font-semibold text-ink mb-3 text-sm">+ Terima Pembayaran</h2>
            {(!openShifts || openShifts.length === 0) ? (
              <p className="text-xs text-bad">Tidak ada shift kasir aktif. Buka shift dulu di menu Shift Kasir.</p>
            ) : (
              <form action={recordPayment} className="space-y-2">
                <input type="hidden" name="reservation_id" value={reservationId} />
                <select name="shift_id" required className="w-full border border-line rounded px-2 py-1.5 text-sm">
                  {openShifts.map((s: any) => <option key={s.id} value={s.id}>{s.shift_name}</option>)}
                </select>
                <input type="number" name="amount" placeholder="Jumlah (Rp)" defaultValue={balanceDue > 0 ? balanceDue : ''} required className="w-full border border-line rounded px-2 py-1.5 text-sm" />
                <select name="method" className="w-full border border-line rounded px-2 py-1.5 text-sm">
                  <option value="cash">Cash</option>
                  <option value="card">Kartu</option>
                  <option value="bank_transfer">Transfer</option>
                  <option value="city_ledger">City Ledger</option>
                  <option value="ewallet">E-Wallet</option>
                  <option value="qris">QRIS</option>
                </select>
                <button className="bg-ink text-white text-sm px-4 py-1.5 rounded font-semibold">Catat Pembayaran</button>
              </form>
            )}
          </div>

          <div className="bg-white rounded-lg border border-line p-5">
            <h2 className="font-semibold text-ink mb-3 text-sm">🔒 Terima Deposit</h2>
            <p className="text-[11px] text-slate mb-2">Deposit/jaminan di awal menginap — akan mengurangi tagihan saat check-out.</p>
            {(!openShifts || openShifts.length === 0) ? (
              <p className="text-xs text-bad">Tidak ada shift kasir aktif.</p>
            ) : (
              <form action={recordPayment} className="space-y-2">
                <input type="hidden" name="reservation_id" value={reservationId} />
                <input type="hidden" name="notes" value="Deposit" />
                <select name="shift_id" required className="w-full border border-line rounded px-2 py-1.5 text-sm">
                  {openShifts.map((s: any) => <option key={s.id} value={s.id}>{s.shift_name}</option>)}
                </select>
                <input type="number" name="amount" placeholder="Jumlah Deposit (Rp)" required className="w-full border border-line rounded px-2 py-1.5 text-sm" />
                <select name="method" className="w-full border border-line rounded px-2 py-1.5 text-sm">
                  <option value="cash">Cash</option>
                  <option value="card">Kartu</option>
                  <option value="bank_transfer">Transfer</option>
                  <option value="ewallet">E-Wallet</option>
                  <option value="qris">QRIS</option>
                </select>
                <button className="bg-brass text-white text-sm px-4 py-1.5 rounded font-semibold w-full">Terima Deposit</button>
              </form>
            )}
          </div>
        </div>

        {/* ADD CHARGE */}
        <div id="add-charge" className="bg-white rounded-lg border border-line p-6 mb-6">
          <h2 className="font-semibold text-ink mb-4">+ Tambah Charge</h2>
          <form action={postCharge.bind(null, reservationId)} className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <label className="block text-xs font-semibold text-slate mb-1">Akun / Departemen</label>
              <select name="revenue_account_id" required className="w-full border border-line rounded px-3 py-2">
                {accounts?.map((a: any) => <option key={a.id} value={a.id}>{a.department} — {a.name}</option>)}
              </select>
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-semibold text-slate mb-1">Deskripsi (opsional)</label>
              <input name="description" className="w-full border border-line rounded px-3 py-2" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate mb-1">Qty</label>
              <input type="number" name="qty" defaultValue={1} min={1} className="w-full border border-line rounded px-3 py-2" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate mb-1">Harga Satuan (Rp)</label>
              <input type="number" name="amount" required className="w-full border border-line rounded px-3 py-2" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate mb-1">Service (%)</label>
              <input type="number" name="service_rate" defaultValue={0} className="w-full border border-line rounded px-3 py-2" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate mb-1">Tax (%)</label>
              <input type="number" name="tax_rate" defaultValue={0} className="w-full border border-line rounded px-3 py-2" />
            </div>
            <div className="col-span-2">
              <button type="submit" className="bg-ink text-white px-5 py-2 rounded font-semibold">Posting Charge</button>
            </div>
          </form>
        </div>

        {isCheckedIn && (
          <>
            {/* F&B QUICK ORDER */}
            <div className="bg-white rounded-lg border border-line p-6 mb-6 flex items-center justify-between">
              <div>
                <h2 className="font-semibold text-ink text-sm">🍽️ Order F&B untuk Kamar Ini</h2>
                <p className="text-xs text-slate">Buat order Room Service langsung, otomatis tertaut ke kamar ini</p>
              </div>
              <Link
                href={`/fnb/pos?reservation_id=${reservationId}`}
                className="text-sm font-semibold bg-ink text-white px-4 py-2 rounded whitespace-nowrap"
              >
                + Buat Order F&B
              </Link>
            </div>

            {/* CHANGE ROOM */}
            <div id="changeroom" className="bg-white rounded-lg border border-line p-6 mb-6">
              <h2 className="font-semibold text-ink mb-3">🔄 Change Room</h2>
              <form action={changeRoom.bind(null, reservationId, reservation.rooms.id)} className="grid grid-cols-3 gap-3">
                <select name="new_room_id" required className="border border-line rounded px-3 py-2 text-sm">
                  <option value="">Pilih kamar tujuan…</option>
                  {availableRooms?.map((r: any) => (
                    <option key={r.id} value={r.id}>{r.room_number} — {r.room_types?.name}</option>
                  ))}
                </select>
                <input name="reason" placeholder="Alasan pindah kamar" className="border border-line rounded px-3 py-2 text-sm col-span-2" />
                <button className="col-span-3 bg-ink text-white text-sm px-4 py-2 rounded font-semibold w-fit">Pindahkan Kamar</button>
              </form>
            </div>

            {/* TRANSFER BILL */}
            {items && items.length > 0 && otherInHouse && otherInHouse.length > 0 && (
              <div id="transfer" className="bg-white rounded-lg border border-line p-6 mb-6">
                <h2 className="font-semibold text-ink mb-1">↔️ Transfer Bill (tamu group)</h2>
                <p className="text-xs text-slate mb-3">Pindahkan item tagihan tertentu ke folio kamar lain dalam grup yang sama.</p>
                <form action={transferBillItems.bind(null, reservationId)} className="space-y-3">
                  <div className="border border-line rounded divide-y divide-line max-h-48 overflow-y-auto">
                    {items.map((i: any) => (
                      <label key={i.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                        <input type="checkbox" name="item_ids" value={i.id} />
                        <span className="flex-1">{i.revenue_accounts?.name}{i.description ? ` — ${i.description}` : ''}</span>
                        <span>Rp {Number(i.amount).toLocaleString('id-ID')}</span>
                      </label>
                    ))}
                  </div>
                  <select name="to_reservation_id" required className="w-full border border-line rounded px-3 py-2 text-sm">
                    <option value="">Pindahkan ke kamar…</option>
                    {otherInHouse.map((r: any) => (
                      <option key={r.id} value={r.id}>{r.rooms?.room_number} — {r.guests?.full_name}</option>
                    ))}
                  </select>
                  <button className="bg-ink text-white text-sm px-4 py-2 rounded font-semibold">Transfer Item Terpilih</button>
                </form>
              </div>
            )}

            {/* SPLIT BILL */}
            {items && items.length > 0 && (
              <div id="split" className="bg-white rounded-lg border border-line p-6 mb-6">
                <h2 className="font-semibold text-ink mb-1">✂️ Split Bill</h2>
                <p className="text-xs text-slate mb-3">Pisahkan item tagihan ke Bill nomor lain — untuk 1 kamar dengan beberapa pembayar berbeda.</p>
                <form action={splitBillItems.bind(null, reservationId)} className="space-y-3">
                  <div className="border border-line rounded divide-y divide-line max-h-48 overflow-y-auto">
                    {items.map((i: any) => (
                      <label key={i.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                        <input type="checkbox" name="item_ids" value={i.id} />
                        <span className="flex-1">Bill {i.bill_group ?? 1} — {i.revenue_accounts?.name}{i.description ? ` — ${i.description}` : ''}</span>
                        <span>Rp {Number(i.amount).toLocaleString('id-ID')}</span>
                      </label>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <select name="bill_group" className="flex-1 border border-line rounded px-3 py-2 text-sm">
                      <option value="2">Pindahkan ke Bill 2</option>
                      <option value="3">Pindahkan ke Bill 3</option>
                      <option value="1">Kembalikan ke Bill 1</option>
                    </select>
                    <button className="bg-ink text-white text-sm px-4 py-2 rounded font-semibold whitespace-nowrap">Split Item Terpilih</button>
                  </div>
                </form>
              </div>
            )}

            {/* CHECK-OUT */}
            <div id="checkout" className="bg-white rounded-lg border-2 border-ink p-6">
              <h2 className="font-semibold text-ink mb-3">🚪 Check-Out</h2>
              {balanceDue <= 0 ? (
                <form action={checkOutWithPrint.bind(null, reservationId, reservation.rooms.id)}>
                  <button className="bg-bad text-white px-5 py-2.5 rounded font-semibold">
                    Check-Out & Cetak Bill
                  </button>
                </form>
              ) : (
                <div>
                  <p className="text-sm text-bad font-semibold mb-3">
                    ⚠️ Saldo Rp {balanceDue.toLocaleString('id-ID')} belum lunas. Lunasi di atas, atau pindahkan ke City Ledger:
                  </p>
                  <form action={checkOutToCityLedgerWithPrint.bind(null, reservationId, reservation.rooms.id)} className="flex gap-2">
                    <select name="ar_account_id" required className="flex-1 border border-line rounded px-3 py-2 text-sm">
                      <option value="">Pilih perusahaan (AR)…</option>
                      {arAccounts?.map((a: any) => <option key={a.id} value={a.id}>{a.company_name}</option>)}
                    </select>
                    <button className="bg-brass text-white px-5 py-2 rounded font-semibold whitespace-nowrap">
                      Checkout ke City Ledger
                    </button>
                  </form>
                </div>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
