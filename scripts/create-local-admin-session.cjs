/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require("node:fs");
const path = require("node:path");
const { loadEnvConfig } = require("@next/env");

const root = path.resolve(__dirname, "..");

/** POST to the local dev server; `npm run dev:https` uses the local mkcert CA, which Node does not trust by itself. */
async function post(url, headers) {
  if (url.protocol !== "https:") {
    const response = await fetch(url, { method: "POST", headers });
    return { ok: response.ok, status: response.status, json: () => response.json() };
  }
  const { ca } = await require("./dev-https-cert.cjs").ensureLocalCertificates({ trust: false });
  const https = require("node:https");
  return new Promise((resolve, reject) => {
    const request = https.request(url, { method: "POST", headers, ca: ca ? fs.readFileSync(ca) : undefined }, response => {
      let body = "";
      response.on("data", chunk => { body += chunk; });
      response.on("end", () => resolve({ ok: response.statusCode >= 200 && response.statusCode < 300, status: response.statusCode, json: async () => JSON.parse(body) }));
    });
    request.on("error", reject);
    request.end();
  });
}

async function main() {
  loadEnvConfig(root);
  const secret = process.env.MESSAGING_SERVICE_SECRET ?? "";
  if (secret.length < 32)
    throw new Error("MESSAGING_SERVICE_SECRET must be configured with at least 32 characters.");
  const httpsDev = fs.existsSync(path.join(root, "certificates", "localhost.pem"));
  const origin = process.env.TANY_MESSAGING_LOCAL_ORIGIN ?? (httpsDev ? "https://localhost:3000" : "http://localhost:3000");
  const response = await post(new URL("/api/dev/dashboard-session", origin), { Authorization: `Bearer ${secret}` });
  if (!response.ok) throw new Error(`Local dashboard handoff failed (${response.status}).`);
  const { path: handoffPath } = await response.json();
  if (typeof handoffPath !== "string" || !handoffPath.startsWith("/api/dashboard/connect?token="))
    throw new Error("Local dashboard handoff returned an invalid path.");
  console.log(`Open this one-time local URL in your browser:\n${origin}${handoffPath}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
