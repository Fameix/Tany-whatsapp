import "server-only";
import { verifyIntegrationAccess } from "@/lib/integration/access";

/** A Super Admin session is valid only when signed with the service secret. */
export async function verifyDirectorySession(secret: string, token: string) {
  if (secret.length < 32 || !token) return false;
  return verifyIntegrationAccess(secret, token, { kind: "directory" }, Date.now(), "tany-dashboard-v1");
}
