/** Edge Function `revoke-sessions`: ver `_shared/account-handlers.ts` (revokeSessions). */
import { serveAccount } from '../_account/serve.ts';
import { revokeSessions } from '../_shared/account-handlers.ts';

serveAccount('revoke-sessions', revokeSessions);
