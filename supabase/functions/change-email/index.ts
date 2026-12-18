/** Edge Function `change-email`: ver `_shared/account-handlers.ts` (changeEmail). */
import { serveAccount } from '../_account/serve.ts';
import { changeEmail } from '../_shared/account-handlers.ts';

serveAccount('change-email', changeEmail);
