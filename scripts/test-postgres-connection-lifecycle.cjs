/* eslint-disable @typescript-eslint/no-require-imports */
// Postgres connection lifecycle: on Workers every connect() gets its own Client, closed on release()
// (a pooled socket reused across requests hangs and is cancelled as error 1101); Node keeps one Pool.
// The staging part writes nothing: it uses advisory locks, client close tracking and pg_stat_activity to
// prove that released connections close and that a transaction left open is discarded with its connection.
const assert = require("node:assert/strict");
const { loadEnvConfig } = require("@next/env");
const { Client } = require("pg");

const tag = `tany-lifecycle-${process.pid}`;
const ms = start => Number(process.hrtime.bigint() - start) / 1e6;
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

function fakeClient({ failConnect = false } = {}) {
  const calls = { connect: 0, end: 0, query: [], errorListeners: 0 };
  return { calls, client: {
    on(event, listener) { if (event === "error") { calls.errorListeners++; calls.emitError = listener; } return this; },
    async connect() { calls.connect++; if (failConnect) throw new Error("connect refused"); },
    async query(text) { calls.query.push(text); return { rows: [] }; },
    async end() { calls.end++; },
  } };
}

async function main() {
  const lifecycle = await import("../lib/data/postgres-client.ts");

  // 1. Per-operation clients, without a database.
  const made = [];
  const pool = lifecycle.perOperationPool("postgres://unused", () => { const f = fakeClient(); made.push(f); return f.client; });
  const a = await pool.connect(), b = await pool.connect();
  assert.equal(made.length, 2, "every connect() gets its own client");
  await a.query("select 1");
  const logged = [], originalError = console.error;
  console.error = (...args) => logged.push(args.join(" "));
  try {
    made[0].calls.emitError(new TypeError("connection reset"));
    a.release(); a.release();
    made[0].calls.emitError(new TypeError("This socket has been closed."));
  } finally { console.error = originalError; }
  assert.deepEqual(logged, ["[POSTGRES_CLIENT_ERROR] TypeError connection reset"], "socket errors in use are logged; pg-cloudflare's close after release is not");
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(made[0].calls.end, 1, "release() closes the client exactly once");
  assert.equal(made[0].calls.errorListeners, 1, "socket errors never become uncaught exceptions");
  assert.equal(made[1].calls.end, 0, "another operation's client is untouched");
  b.release();
  const failing = fakeClient({ failConnect: true });
  await assert.rejects(lifecycle.perOperationPool("postgres://unused", () => failing.client).connect(), /connect refused/);
  assert.equal(failing.calls.end, 1, "a failed connect still closes the client");
  assert.equal(lifecycle.isWorkersRuntime(), false, "Node is not the Workers runtime");
  console.log("PASS each Workers connect() gets its own client; release() closes it once; failed connects are closed; socket errors are handled (logged only while in use)");

  // 2. Node keeps the shared Pool (unchanged behaviour).
  loadEnvConfig(process.cwd());
  assert.equal(process.env.MESSAGING_POSTGRES_TARGET, "staging", "requires explicit staging target");
  const url = process.env.DATABASE_URL;
  assert.ok(url, "DATABASE_URL required");
  assert.doesNotMatch(`${new URL(url).hostname}${new URL(url).pathname}`, /prod|production|live/i, "production target forbidden");
  assert.equal(lifecycle.postgresTransactionPool(), lifecycle.postgresTransactionPool(), "Node reuses one Pool");
  console.log("PASS Node keeps one shared Pool");

  // 3. Real per-operation connections against staging (read-only).
  const tagged = new URL(url); tagged.searchParams.set("application_name", tag);
  // Client side: every Client the app opened must have ended. Server side: Neon's pooler (pgbouncer) keeps
  // its own idle server connections, so the check is that none of ours is busy or inside a transaction.
  const opened = { created: 0, ended: 0 };
  const real = lifecycle.perOperationPool(tagged.toString(), connectionString => {
    const client = new Client({ connectionString }); opened.created++;
    const end = client.end.bind(client);
    client.end = () => end().finally(() => { opened.ended++; });
    return client;
  });
  const observer = new Client({ connectionString: url }); await observer.connect();
  const openTagged = async () => (opened.created - opened.ended) + Number((await observer.query("select count(*)::int as n from pg_stat_activity where application_name=$1 and (state <> 'idle' or xact_start is not null)", [tag])).rows[0].n);
  const waitClosed = async () => { for (let i = 0; i < 50 && await openTagged(); i++) await new Promise(r => setTimeout(r, 100)); return openTagged(); };
  try {
    const connectMs = [], queryMs = [];
    for (let i = 0; i < 10; i++) {
      let t = process.hrtime.bigint();
      const client = await real.connect(); connectMs.push(ms(t));
      try { t = process.hrtime.bigint(); await client.query("select 1"); queryMs.push(ms(t)); }
      finally { client.release(); }
    }
    assert.equal(await waitClosed(), 0, "sequential operations leave no open connections");

    // A transaction left open (no commit/rollback) is discarded when release() closes its connection.
    const lockKey = 0x7a11c0de;
    const held = await real.connect();
    await held.query("begin");
    await held.query("select pg_advisory_xact_lock($1)", [lockKey]);
    assert.equal((await observer.query("select pg_try_advisory_xact_lock($1) as ok", [lockKey])).rows[0].ok, false, "the open transaction holds its lock");
    held.release();
    assert.equal(await waitClosed(), 0);
    await observer.query("begin");
    assert.equal((await observer.query("select pg_try_advisory_xact_lock($1) as ok", [lockKey])).rows[0].ok, true, "releasing discarded the open transaction");
    await observer.query("rollback");

    // A failed statement inside a transaction: the callers' rollback + release leave nothing behind.
    const broken = await real.connect();
    try {
      await broken.query("begin");
      await assert.rejects(broken.query("select 1/0"), /division by zero/);
      await broken.query("rollback");
    } finally { broken.release(); }
    assert.equal(await waitClosed(), 0, "error paths leave no open connections");

    // Parallel operations (several requests at once).
    let errors = 0;
    const t = process.hrtime.bigint();
    await Promise.all(Array.from({ length: 8 }, async () => {
      const client = await real.connect();
      try { await client.query("begin"); await client.query("select pg_sleep(0.05)"); await client.query("commit"); }
      catch { errors++; }
      finally { client.release(); }
    }));
    const parallelMs = ms(t);
    assert.equal(errors, 0);
    assert.equal(await waitClosed(), 0, "parallel operations leave no open connections");

    // Pooled reference (Node behaviour): an already-open connection.
    const shared = lifecycle.postgresTransactionPool();
    const pooledMs = [];
    for (let i = 0; i < 10; i++) { const t0 = process.hrtime.bigint(); const c = await shared.connect(); try { await c.query("select 1"); } finally { c.release(); } pooledMs.push(ms(t0)); }
    assert.equal(opened.ended, opened.created, "every client the app opened was closed");
    console.log(`PASS staging: ${opened.created}/${opened.created} clients closed and no busy or in-transaction sessions after sequential, open-transaction, failed-statement and 8 parallel operations; 0 errors
  per-operation connect: median ${median(connectMs).toFixed(0)}ms (min ${Math.min(...connectMs).toFixed(0)}, max ${Math.max(...connectMs).toFixed(0)}) · query: median ${median(queryMs).toFixed(0)}ms
  8 parallel transactions: ${parallelMs.toFixed(0)}ms total · pooled Node connect+query (reference): median ${median(pooledMs).toFixed(0)}ms`);
  } finally {
    await observer.end();
    await (lifecycle.postgresTransactionPool()).end?.();
  }
}

main().then(() => process.exit(0)).catch(error => { console.error(error); process.exit(1); });
