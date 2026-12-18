/** Edge Function `delete-my-account`: ver `_shared/account-handlers.ts` (deleteMyAccount). */
import { serveAccount } from '../_account/serve.ts';
import { deleteMyAccount } from '../_shared/account-handlers.ts';

serveAccount('delete-my-account', deleteMyAccount);
