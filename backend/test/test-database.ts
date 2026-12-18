import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { config } from 'dotenv';
import pg from 'pg';

/**
 * A fresh Postgres database with the migrations applied, on the server that
 * DATABASE_URL in .env points at (one per test file, so files running in
 * parallel never share rows). `drop()` removes it.
 */
export async function createTestDatabase(): Promise<{
  url: string;
  drop: () => Promise<void>;
}> {
  config({ quiet: true });
  const base = process.env.DATABASE_URL;
  if (!base) {
    throw new Error('DATABASE_URL is not set: e2e tests need a Postgres server');
  }

  const name = `test_${randomBytes(6).toString('hex')}`;
  const admin = new URL(base);
  admin.pathname = '/postgres';
  admin.search = '';
  const url = new URL(base);
  url.pathname = `/${name}`;

  await withClient(admin.toString(), (client) =>
    client.query(`CREATE DATABASE "${name}"`),
  );
  execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: url.toString() },
    stdio: 'pipe',
  });

  return {
    url: url.toString(),
    drop: async () => {
      await withClient(admin.toString(), (client) =>
        client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`),
      );
    },
  };
}

async function withClient<T>(
  connectionString: string,
  fn: (client: pg.Client) => Promise<T>,
): Promise<T> {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}
