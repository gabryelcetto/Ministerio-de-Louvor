/** Edge Function `export-my-data`: ver `_shared/account-handlers.ts` (exportMyData). */
import { serveAccount } from '../_account/serve.ts';
import { exportMyData } from '../_shared/account-handlers.ts';

serveAccount('export-my-data', exportMyData);
