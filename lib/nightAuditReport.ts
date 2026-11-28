import { createClient } from '@/lib/supabase/server';

export type ReportLine = {
  label: string;
  todayActual: number;
  todayBudget: number;
  mtdActual: number;
  mtdBudget: number;
  varianceVsBudget: number;
  lastYearActual: number;
  varianceVsLastYear: number;
  varianceVsLastYearPct: number;
  isSectionTotal?: boolean;
};

function daysInMonth(year: number, month: number) {
  return new Date(year, month, 0).getDate();
}

function shiftYear(dateStr: string, delta: number) {
  const d = new Date(dateStr + 'T00:00:00');
  d.setFullYear(d.getFullYear() + delta);
  return d.toISOString().slice(0, 10);
}

function monthStart(dateStr: string) {
  return dateStr.slice(0, 8) + '01';
}

async function getBudgetMonthly(supabase: any, code: string, year: number, month: number) {
  const { data } = await supabase
    .from('budgets')
    .select('monthly_budget')
    .eq('metric_code', code)
    .eq('year', year)
    .eq('month', month)
    .maybeSingle();
  return Number(data?.monthly_budget ?? 0);
}

async function sumFolioByCode(supabase: any, code: string, dateFrom: string, dateTo: string) {
  const { data } = await supabase
    .from('folio_items')
    .select('amount, revenue_accounts!inner(code)')
    .eq('revenue_accounts.code', code)
    .gte('transaction_date', dateFrom)
    .lte('transaction_date', dateTo);
  return (data ?? []).reduce((s: number, r: any) => s + Number(r.amount), 0);
}

function buildLine(
  label: string,
  todayActual: number,
  todayBudget: number,
  mtdActual: number,
  mtdBudget: number,
  lastYearActual: number,
  isSectionTotal = false
): ReportLine {
  const varianceVsBudget = todayActual - todayBudget;
  const varianceVsLastYear = todayActual - lastYearActual;
  const varianceVsLastYearPct = lastYearActual !== 0 ? (varianceVsLastYear / lastYearActual) * 100 : 0;
  return {
    label,
    todayActual,
    todayBudget,
    mtdActual,
    mtdBudget,
    varianceVsBudget,
    lastYearActual,
    varianceVsLastYear,
    varianceVsLastYearPct,
    isSectionTotal
  };
}

async function getStatLine(supabase: any, label: string, field: string, code: string, date: string, year: number, month: number, dim: number, dayNum: number) {
  const lastYearDate = shiftYear(date, -1);

  const [{ data: todayRow }, { data: lastYearRow }, { data: mtdRows }, monthlyBudget] = await Promise.all([
    supabase.from('night_audit_stats').select(field).eq('stat_date', date).maybeSingle(),
    supabase.from('night_audit_stats').select(field).eq('stat_date', lastYearDate).maybeSingle(),
    supabase.from('night_audit_stats').select(field).gte('stat_date', monthStart(date)).lte('stat_date', date),
    getBudgetMonthly(supabase, code, year, month)
  ]);

  const todayBudget = dim > 0 ? monthlyBudget / dim : 0;
  const mtdBudget = dim > 0 ? (monthlyBudget / dim) * dayNum : 0;

  const todayActual = Number((todayRow as any)?.[field] ?? 0);
  const lastYearActual = Number((lastYearRow as any)?.[field] ?? 0);
  const mtdActual = (mtdRows ?? []).reduce((s: number, r: any) => s + Number(r[field] ?? 0), 0);

  return buildLine(label, todayActual, todayBudget, mtdActual, mtdBudget, lastYearActual);
}

async function getRevenueLine(supabase: any, label: string, code: string, date: string, year: number, month: number, dim: number, dayNum: number) {
  const lastYearDate = shiftYear(date, -1);

  const [todayActual, mtdActual, lastYearActual, monthlyBudget] = await Promise.all([
    sumFolioByCode(supabase, code, date, date),
    sumFolioByCode(supabase, code, monthStart(date), date),
    sumFolioByCode(supabase, code, lastYearDate, lastYearDate),
    getBudgetMonthly(supabase, code, year, month)
  ]);

  const todayBudget = dim > 0 ? monthlyBudget / dim : 0;
  const mtdBudget = dim > 0 ? (monthlyBudget / dim) * dayNum : 0;

  return buildLine(label, todayActual, todayBudget, mtdActual, mtdBudget, lastYearActual);
}

function sumLines(lines: ReportLine[]): Omit<ReportLine, 'label' | 'isSectionTotal'> {
  return {
    todayActual: lines.reduce((s, l) => s + l.todayActual, 0),
    todayBudget: lines.reduce((s, l) => s + l.todayBudget, 0),
    mtdActual: lines.reduce((s, l) => s + l.mtdActual, 0),
    mtdBudget: lines.reduce((s, l) => s + l.mtdBudget, 0),
    varianceVsBudget: lines.reduce((s, l) => s + l.varianceVsBudget, 0),
    lastYearActual: lines.reduce((s, l) => s + l.lastYearActual, 0),
    varianceVsLastYear: lines.reduce((s, l) => s + l.varianceVsLastYear, 0),
    varianceVsLastYearPct: 0
  };
}

export async function getNightAuditReport(date: string) {
  const supabase = createClient();
  const d = new Date(date + 'T00:00:00');
  const year = d.getFullYear();
  const month = d.getMonth() + 1;
  const dim = daysInMonth(year, month);
  const dayNum = d.getDate();

  const statDefs: [string, string, string][] = [
    ['AVAILABLE ROOM', 'available_room', 'AVAILABLE_ROOM'],
    ['ROOMS OCCUPIED', 'rooms_occupied', 'ROOMS_OCCUPIED'],
    ['COMPLIMENTARY ROOMS', 'complimentary_rooms', 'COMPLIMENTARY_ROOMS'],
    ['DAY USE ROOM', 'day_use_room', 'DAY_USE_ROOM'],
    ['DOUBLE OCCUPANCY (TRANS)', 'double_occ_trans', 'DOUBLE_OCC_TRANS'],
    ['DOUBLE OCCUPANCY (COMP)', 'double_occ_comp', 'DOUBLE_OCC_COMP'],
    ['NO OF GUEST (TRANS)', 'guest_trans', 'GUEST_TRANS'],
    ['NO OF GUEST (COMP)', 'guest_comp', 'GUEST_COMP'],
    ['DAY USE GUEST', 'day_use_guest', 'DAY_USE_GUEST'],
    ['HOUSE USE', 'house_use', 'HOUSE_USE'],
    ['ROOMS SOLD', 'rooms_sold', 'ROOMS_SOLD'],
    ['FOOD COVERS', 'food_covers', 'FOOD_COVERS']
  ];

  const statLines: ReportLine[] = await Promise.all(
    statDefs.map(([label, field, code]) => getStatLine(supabase, label, field, code, date, year, month, dim, dayNum))
  );

  // Occupancy rate % and Average Room Rate are derived, not stored directly
  const roomsSold = statLines.find((l) => l.label === 'ROOMS SOLD')!;
  const availableRoom = statLines.find((l) => l.label === 'AVAILABLE ROOM')!;
  const roomRevenue = await getRevenueLine(supabase, 'TOTAL ROOM REVENUE', 'ROOM_REV', date, year, month, dim, dayNum);

  const occRate = buildLine(
    'OCCUPANCY RATE %',
    availableRoom.todayActual ? (roomsSold.todayActual / availableRoom.todayActual) * 100 : 0,
    availableRoom.todayBudget ? (roomsSold.todayBudget / availableRoom.todayBudget) * 100 : 0,
    availableRoom.mtdActual ? (roomsSold.mtdActual / availableRoom.mtdActual) * 100 : 0,
    availableRoom.mtdBudget ? (roomsSold.mtdBudget / availableRoom.mtdBudget) * 100 : 0,
    availableRoom.lastYearActual ? (roomsSold.lastYearActual / availableRoom.lastYearActual) * 100 : 0
  );
  const avgRate = buildLine(
    'AVERAGE ROOM RATE',
    roomsSold.todayActual ? roomRevenue.todayActual / roomsSold.todayActual : 0,
    roomsSold.todayBudget ? roomRevenue.todayBudget / roomsSold.todayBudget : 0,
    roomsSold.mtdActual ? roomRevenue.mtdActual / roomsSold.mtdActual : 0,
    roomsSold.mtdBudget ? roomRevenue.mtdBudget / roomsSold.mtdBudget : 0,
    roomsSold.lastYearActual ? roomRevenue.lastYearActual / roomsSold.lastYearActual : 0
  );

  const { data: accounts } = await supabase.from('revenue_accounts').select('*').order('sort_order');

  async function buildCategory(category: string, label: string) {
    const accs = (accounts ?? []).filter((a: any) => a.category === category);
    const lines: ReportLine[] = await Promise.all(
      accs.map((a: any) => getRevenueLine(supabase, a.name, a.code, date, year, month, dim, dayNum))
    );
    const total = sumLines(lines);
    const totalLine: ReportLine = {
      label,
      ...total,
      varianceVsLastYearPct: total.lastYearActual !== 0 ? (total.varianceVsLastYear / total.lastYearActual) * 100 : 0,
      isSectionTotal: true
    };
    return { lines, totalLine };
  }

  const [food, beverage, fbSundry, otherSundry] = await Promise.all([
    buildCategory('food', 'TOTAL FOOD REVENUE'),
    buildCategory('beverage', 'TOTAL BEVERAGE REVENUE'),
    buildCategory('fb_sundry', 'FB SUNDRY REVENUE'),
    buildCategory('other_sundry', 'OTHER SUNDRY REVENUE')
  ]);

  const totalFoodBeverage = sumLines([food.totalLine, beverage.totalLine, fbSundry.totalLine]);
  const totalFBLine: ReportLine = {
    label: 'TOTAL F&B REVENUE',
    ...totalFoodBeverage,
    varianceVsLastYearPct:
      totalFoodBeverage.lastYearActual !== 0
        ? (totalFoodBeverage.varianceVsLastYear / totalFoodBeverage.lastYearActual) * 100
        : 0,
    isSectionTotal: true
  };

  const totalAll = sumLines([roomRevenue, totalFBLine, otherSundry.totalLine]);
  const totalRevenueLine: ReportLine = {
    label: 'TOTAL REVENUE',
    ...totalAll,
    varianceVsLastYearPct: totalAll.lastYearActual !== 0 ? (totalAll.varianceVsLastYear / totalAll.lastYearActual) * 100 : 0,
    isSectionTotal: true
  };

  // Service & tax summary (from folio_items directly, all accounts, for the date range)
  async function sumField(field: 'service_amount' | 'tax_amount', dateFrom: string, dateTo: string) {
    const { data } = await supabase.from('folio_items').select(field).gte('transaction_date', dateFrom).lte('transaction_date', dateTo);
    return (data ?? []).reduce((s: number, r: any) => s + Number(r[field]), 0);
  }

  const [todayService, mtdService, todayTax, mtdTax] = await Promise.all([
    sumField('service_amount', date, date),
    sumField('service_amount', monthStart(date), date),
    sumField('tax_amount', date, date),
    sumField('tax_amount', monthStart(date), date)
  ]);

  return {
    date,
    stats: [...statLines, occRate, avgRate, roomRevenue],
    food,
    beverage,
    fbSundry,
    totalFBLine,
    otherSundry,
    totalRevenueLine,
    services: { today: todayService, mtd: mtdService },
    tax: { today: todayTax, mtd: mtdTax },
    dim,
    dayNum
  };
}
