import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';

let prismaInstance: PrismaClient | null = null;
let dbHealthy: boolean | null = null;

export function hasDatabaseUrl(): boolean {
  return Boolean(process.env.DATABASE_URL_POOLED || process.env.DATABASE_URL);
}

export function getPrismaClient(): PrismaClient | null {
  if (!hasDatabaseUrl()) return null;
  if (!prismaInstance) {
    const connectionString = process.env.DATABASE_URL_POOLED || process.env.DATABASE_URL;
    prismaInstance = new PrismaClient({
      adapter: new PrismaPg({ connectionString, max: Number(process.env.DATABASE_POOL_MAX || 10) }),
      log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
    });
  }
  return prismaInstance;
}

export async function checkDatabaseConnection(): Promise<boolean> {
  const client = getPrismaClient();
  if (!client) {
    dbHealthy = false;
    return false;
  }
  try {
    await client.$queryRaw`SELECT 1`;
    dbHealthy = true;
    return true;
  } catch (err) {
    console.warn('[Rabiscaria DB] PostgreSQL unavailable, using durable fallback store:', (err as Error).message);
    dbHealthy = false;
    return false;
  }
}

export function isDatabaseHealthy(): boolean {
  return dbHealthy === true;
}
