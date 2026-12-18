/** Edge Function `admin-change-email`: ver `_shared/account-handlers.ts` (adminChangeEmail). */
import { serveAccount } from '../_account/serve.ts';
import { adminChangeEmail } from '../_shared/account-handlers.ts';

serveAccount('admin-change-email', adminChangeEmail);
