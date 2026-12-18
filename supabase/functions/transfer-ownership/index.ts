/** Edge Function `transfer-ownership`: ver `_shared/account-handlers.ts` (transferOwnership). */
import { serveAccount } from '../_account/serve.ts';
import { transferOwnership } from '../_shared/account-handlers.ts';

serveAccount('transfer-ownership', transferOwnership);
