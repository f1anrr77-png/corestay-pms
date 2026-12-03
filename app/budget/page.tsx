import { createClient, getProfile } from '@/lib/supabase/server';
import Sidebar from '@/components/Sidebar';
import { upsertBudget } from './actions';

const STAT_METRICS = [
  { code: 'AVAILABLE_ROOM', label: 'Available Room' },
  { code: 'ROOMS_OCCUPIED', label: 'Rooms Occupied' },
  { code: 'COMPLIMENTARY_ROOMS', label: 'Complimentary Rooms' },
  { code: 'DAY_USE_ROOM', label: 'Day Use Room' },
  { code: 'HOUSE_USE', label: 'House Use' },
  { code: 'FOOD_COVERS', label: 'Food Covers' }
];

export default async function BudgetPage() {
  const profile = await getProfile();
  const supabase = createClient();

  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;

  const { data: revenueAccounts } = await supabase
    .from('revenue_accounts')
    .select('code, name, department')
    .order('sort_order');

  const { data: existingBudgets } = await supabase
    .from('budgets')
    .select('*')
    .eq('year', year)
    .eq('month', month);

  const budgetMap = new Map((existingBudgets ?? []).map((b: any) => [b.metric_code, b.monthly_budget]));

  const allMetrics = [
    ...STAT_METRICS,
    ...(revenueAccounts ?? []).map((a: any) => ({ code: a.code, label: `${a.department} — ${a.name}` }))
  ];

  return (
    <div className="flex">
      <Sidebar role={profile?.role ?? 'admin'} fullName={profile?.full_name ?? ''} property={(profile as any)?.properties ?? null} />
      <main className="flex-1 p-8">
        <h1 className="font-display text-2xl text-ink mb-1">Budget Bulanan</h1>
        <p className="text-slate text-sm mb-6">
          Periode {month}/{year} — dipakai untuk kolom Budget di Night Audit Report (dibagi rata per hari)
        </p>

        <div className="bg-white rounded-lg border border-line divide-y divide-line">
          {allMetrics.map((m) => (
            <form
              key={m.code}
              action={upsertBudget}
              className="flex items-center justify-between px-4 py-3 gap-4"
            >
              <input type="hidden" name="metric_code" value={m.code} />
              <input type="hidden" name="year" value={year} />
              <input type="hidden" name="month" value={month} />
              <span className="text-sm text-ink flex-1">{m.label}</span>
              <input
                type="number"
                name="monthly_budget"
                defaultValue={budgetMap.get(m.code) ?? 0}
                className="w-40 border border-line rounded px-3 py-1.5 text-sm text-right"
              />
              <button className="text-xs font-semibold bg-ink text-white px-3 py-1.5 rounded">Simpan</button>
            </form>
          ))}
        </div>
      </main>
    </div>
  );
}
