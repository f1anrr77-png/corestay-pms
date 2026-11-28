'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';

export async function upsertBudget(formData: FormData) {
  const supabase = createClient();
  const metricCode = String(formData.get('metric_code'));
  const year = Number(formData.get('year'));
  const month = Number(formData.get('month'));
  const monthlyBudget = Number(formData.get('monthly_budget') || 0);

  const { error } = await supabase
    .from('budgets')
    .upsert(
      { metric_code: metricCode, year, month, monthly_budget: monthlyBudget },
      { onConflict: 'metric_code,year,month' }
    );
  if (error) throw new Error(`Gagal simpan budget: ${error.message}`);

  revalidatePath('/budget');
}
