/* eslint-disable @typescript-eslint/no-require-imports */
// Sign-in responses: an HTML error/challenge page, an empty body or non-object JSON never reaches
// `response.json()` in the form (no "Unexpected token '<'"), and the APIs answer malformed bodies with JSON.
const assert = require("node:assert/strict");
const fs = require("node:fs");

async function main() {
  const { readAuthResponse, authFailureMessage } = await import("../lib/auth/auth-response.ts");
  const html = "<!DOCTYPE html><html><body>Worker threw exception</body></html>";
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  const fallback = "We could not send a code right now.";

  assert.deepEqual(await readAuthResponse(json({ ok: true, channel: "whatsapp" })), { ok: true, channel: "whatsapp" });
  const limited = json({ message: "Please wait before requesting another code.", retryAfter: 42 }, 429);
  const limitedResult = await readAuthResponse(limited);
  assert.equal(limitedResult.retryAfter, 42);
  assert.equal(authFailureMessage(limited, limitedResult, fallback), "Please wait before requesting another code.", "the API's own message is kept");

  for (const status of [200, 403, 500, 502, 503, 530]) {
    const page = new Response(html, { status, headers: { "Content-Type": "text/html; charset=UTF-8" } });
    const result = await readAuthResponse(page);
    assert.equal(result, null, `HTML ${status} is not parsed`);
    const message = authFailureMessage(page, result, fallback);
    assert.doesNotMatch(message, /Unexpected token|DOCTYPE|</, `HTML ${status} never leaks into the message`);
    assert.ok(message.startsWith(fallback));
  }
  assert.equal(authFailureMessage(new Response(html, { status: 503, headers: { "Content-Type": "text/html" } }), null, fallback), `${fallback} (Error 503)`);
  assert.equal(authFailureMessage(new Response(html, { status: 200, headers: { "Content-Type": "text/html" } }), null, fallback), `${fallback} The server sent an unexpected response.`);
  assert.equal(authFailureMessage(new Response("", { status: 429 }), null, fallback), "Too many attempts. Try again later.");
  assert.equal(await readAuthResponse(new Response(html, { status: 200, headers: { "Content-Type": "application/json" } })), null, "a mislabelled HTML body is not thrown");
  assert.equal(await readAuthResponse(new Response("", { status: 200 })), null, "an empty body");
  assert.equal(await readAuthResponse(json(["x"])), null, "a JSON array is not a result");
  assert.equal(await readAuthResponse(json("Bad request.", 400)), null, "a JSON string is not a result");
  console.log("PASS HTML error pages, empty bodies and non-object JSON become readable sign-in messages; API messages and retryAfter are kept");

  const form = fs.readFileSync("app/login/phone-login-form.tsx", "utf8");
  assert.doesNotMatch(form, /response\.json\(/, "the form never parses a response directly");
  assert.match(form, /readAuthResponse\(response\)/);
  for (const route of ["app/api/auth/phone/request/route.ts", "app/api/auth/phone/verify/route.ts"]) {
    const source = fs.readFileSync(route, "utf8");
    assert.match(source, /request\.json\(\)\.catch\(\(\) => null\)/, `${route} answers a malformed body with JSON`);
    assert.match(source, /console\.error\("\[PHONE_LOGIN_(REQUEST|VERIFY)_FAILED\]"/, `${route} logs unexpected failures`);
    assert.doesNotMatch(source.match(/console\.error\("\[PHONE_LOGIN_[A-Z]+_FAILED\]"[^;]*;/)[0], /body\.|\bphone\b|\bcode\b/, `${route} never logs the phone or code`);
  }
  console.log("PASS the sign-in form reads every response safely; both APIs return JSON for malformed bodies and log unexpected failures without the phone or code");
}

main().catch(error => { console.error(error); process.exit(1); });
