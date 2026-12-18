/** Edge Function `mfa-recovery`: ver `_shared/account-handlers.ts` (mfaRecovery). */
import { serveAccount } from '../_account/serve.ts';
import { mfaRecovery } from '../_shared/account-handlers.ts';

serveAccount('mfa-recovery', mfaRecovery);
