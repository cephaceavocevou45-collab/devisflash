import 'server-only';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from './schema';

const connectionString = process.env.DATABASE_URL;
const globalForDb = globalThis as typeof globalThis & { devisflashPool?: Pool };
const pool = globalForDb.devisflashPool ?? new Pool({
  connectionString: connectionString || 'postgresql://localhost/devisflash',
  max: 5,
  idleTimeoutMillis: 10_000,
  connectionTimeoutMillis: 5_000,
});
if (process.env.NODE_ENV !== 'production') globalForDb.devisflashPool = pool;

export const db = drizzle(pool, { schema });
