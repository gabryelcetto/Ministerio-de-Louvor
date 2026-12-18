/** Edge Function `confirm-password`: ver `_shared/account-handlers.ts` (confirmPassword). */
import { serveAccount } from '../_account/serve.ts';
import { confirmPassword } from '../_shared/account-handlers.ts';

serveAccount('confirm-password', confirmPassword);
