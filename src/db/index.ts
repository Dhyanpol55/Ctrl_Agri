import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export function isPostgresConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim() || process.env.SQL_HOST?.trim());
}

export const createPool = () => {
  if (!global._postgresPool) {
    const databaseUrl = process.env.DATABASE_URL?.trim();
    global._postgresPool = databaseUrl
      ? new Pool({
          connectionString: databaseUrl,
          ssl: { rejectUnauthorized: false }, // Required for Supabase Pooler on Render
          max: 5, // Keep pool compact on Supabase Free Tier
          idleTimeoutMillis: 30000,
          connectionTimeoutMillis: 15000,
        })
      : new Pool({
          host: process.env.SQL_HOST,
          user: process.env.SQL_USER,
          password: process.env.SQL_PASSWORD,
          database: process.env.SQL_DB_NAME,
          max: 5,
          idleTimeoutMillis: 30000,
          connectionTimeoutMillis: 15000,
        });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err.message);
    });
  }
  return global._postgresPool;
};

export async function checkDatabaseConnectivity(): Promise<boolean> {
  if (!isPostgresConfigured()) return false;
  try {
    const pool = createPool();
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}

let db: ReturnType<typeof drizzle<typeof schema>>;
try {
  if (!isPostgresConfigured()) {
    throw new Error('Postgres not configured');
  }
  const pool = createPool();
  db = drizzle(pool, { schema });
} catch {
  console.warn('[AI Studio] Database not connected — using mock');
  const noOp = {
    findMany: async () => [],
    findFirst: async () => null,
    findUnique: async () => null,
    create: async (d: any) => d?.data ?? {},
    update: async (d: any) => d?.data ?? {},
    delete: async () => ({}),
  };
  db = new Proxy({} as any, {
    get: (_, prop) => (prop === 'query' ? new Proxy({}, { get: () => noOp }) : async () => []),
  });
}

export { db };
