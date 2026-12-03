import { createDbClient } from './server';

// Dipakai endpoint server-ke-server (mis. webhook OTA) yang tidak punya sesi user.
// Aksesnya dijaga dengan validasi webhook_secret di dalam route handler.
export function createServiceRoleClient() {
  return createDbClient({ withSession: false });
}
