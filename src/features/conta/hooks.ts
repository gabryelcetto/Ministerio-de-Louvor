import { useQuery } from '@tanstack/react-query';
import { useSession } from '@/features/auth';
import { supabase } from '@/services/supabase';
import { jwtAal } from '../../../supabase/functions/_shared/account';

/** 2FA da sessão atual, sem rede: o fator vem no usuário e o nível, no próprio token. */
export function useSecondFactor() {
  const { session } = useSession();
  const factor = session?.user.factors?.find((f) => f.status === 'verified');
  const verified = session ? jwtAal(session.access_token) === 'aal2' : false;
  return { factorId: factor?.id ?? null, verified, pending: Boolean(factor) && !verified };
}

export function useFactors() {
  return useQuery({
    queryKey: ['mfa-factors'],
    queryFn: async () => {
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error) throw error;
      return data.totp.filter((f) => f.status === 'verified');
    },
  });
}
