import "server-only";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { Client, Pool } from "pg";

/** Lazily constructed so Firestore-only deployments never require DATABASE_URL. */
export function postgresDb() {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) throw new Error("DATABASE_URL is required for PostgreSQL messaging persistence.");
  return drizzle(neon(url));
}

export type TransactionPool = Pick<Pool, "connect">;
type TransactionClient = Awaited<ReturnType<Pool["connect"]>>;

/** Workers cannot use a socket opened by another request: a pooled connection reused across
 * requests never resolves and the runtime cancels the request as hung (error 1101). */
export const isWorkersRuntime = () => typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";

/** One Client per connect(), closed on release(). Closing the connection also discards any
 * transaction left open, so nothing outlives the request that opened it. */
export function perOperationPool(connectionString: string, createClient = (url: string) => new Client({ connectionString: url })): TransactionPool {
  return {
    async connect(): Promise<TransactionClient> {
      const client = createClient(connectionString);
      let released = false;
      // A socket error would otherwise be an unhandled 'error' event (an uncaught exception). After
      // release(), pg-cloudflare reports its own close ("This socket has been closed."); that is expected.
      client.on("error", (error: Error) => { if (!released) console.error("[POSTGRES_CLIENT_ERROR]", error.name, error.message.slice(0, 120)); });
      try { await client.connect(); } catch (error) { released = true; await client.end().catch(() => undefined); throw error; }
      return {
        query: (text, values) => client.query(text, values),
        release() {
          if (released) return;
          released = true;
          void client.end().catch(() => undefined);
        },
      };
    },
  };
}

let transactionPool: Pool | undefined;
/** Dedicated transaction-capable connection for the few operations that need
 * multi-statement atomicity. Uses the same DATABASE_URL and staging guard.
 * Node keeps one shared Pool; Workers get a connection per operation. */
export function postgresTransactionPool(): TransactionPool {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) throw new Error("DATABASE_URL is required for PostgreSQL messaging persistence.");
  if (isWorkersRuntime()) return perOperationPool(url);
  transactionPool ??= new Pool({ connectionString: url, max: 4 });
  return transactionPool;
}
