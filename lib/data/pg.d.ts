declare module "pg" {
  export class Pool {
    constructor(config?: { connectionString?: string; max?: number });
    connect(): Promise<{
      query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
      release(): void;
    }>;
  }
  export class Client {
    constructor(config?: { connectionString?: string });
    connect(): Promise<void>;
    query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
    end(): Promise<void>;
    on(event: "error", listener: (error: Error) => void): this;
  }
}
