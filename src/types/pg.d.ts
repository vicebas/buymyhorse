declare module "pg" {
  export type PoolConfig = {
    connectionString?: string;
    host?: string;
    port?: number;
    user?: string;
    database?: string;
    ssl?: boolean;
    max?: number;
    password?: string | (() => Promise<string>);
  };

  export class Pool {
    constructor(config?: PoolConfig);
    query(text: string, values?: unknown[]): Promise<{ rows: unknown[]; rowCount: number | null }>;
    end(): Promise<void>;
  }
}
