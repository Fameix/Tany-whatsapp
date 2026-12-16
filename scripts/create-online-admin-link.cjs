/* eslint-disable @typescript-eslint/no-require-imports */
/** Prints a two-minute Super Admin sign-in link for the online service. Needs the online MESSAGING_SERVICE_SECRET. */
const path = require("node:path");
const { createHmac } = require("node:crypto");

const origin = "https://tany-whatsapp.tany-8b9.workers.dev";

function createAdminLink(secret, now = Date.now()) {
  if (secret.length < 32) throw new Error("MESSAGING_SERVICE_SECRET must be configured with at least 32 characters.");
  const payload = Buffer.from(JSON.stringify({
    aud: "tany-admin-link-v1", exp: Math.floor(now / 1000) + 120, scope: { kind: "directory" },
  })).toString("base64url");
  return `${origin}/api/dashboard/admin-link?token=${payload}.${createHmac("sha256", secret).update(payload).digest("base64url")}`;
}

module.exports = { createAdminLink };

if (require.main === module) {
  require("@next/env").loadEnvConfig(path.resolve(__dirname, ".."));
  try {
    console.log(`Open this link within 2 minutes. Anyone who has it can sign in as Super Admin, so don't share it:\n${createAdminLink(process.env.MESSAGING_SERVICE_SECRET ?? "")}`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
