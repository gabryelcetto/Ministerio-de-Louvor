import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/services/supabase';
import { parsePlanUsage, type PlanUsage } from './usage';

/** Uso do plano gratuito. O banco recusa (42501) quem não tem permissions.manage. */
export async function fetchPlanUsage(): Promise<PlanUsage> {
  const { data, error } = await supabase.rpc('usage_snapshot');
  if (error) throw error;
  return parsePlanUsage(data);
}

export function usePlanUsage(enabled: boolean) {
  return useQuery({ queryKey: ['plan-usage'] as const, queryFn: fetchPlanUsage, enabled });
}
