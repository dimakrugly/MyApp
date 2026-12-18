import { ConfigService } from '@nestjs/config';
import { AuthenticationStorage } from '@nestjs/authentication';
import { authenticationStoreContract } from '@nestjs/authentication/testing';
import { PrismaService } from '../src/database/prisma.service.js';
import { PrismaRefreshTokenStore } from '../src/auth/prisma-refresh-token.store.js';
import { createTestDatabase } from './test-database.js';

const database = await createTestDatabase();
const prisma = new PrismaService(
  new ConfigService({ DATABASE_URL: database.url }),
);

afterAll(async () => {
  await prisma.$disconnect();
  await database.drop();
});

describe('PrismaRefreshTokenStore', () => {
  const cases = authenticationStoreContract(
    () => ({
      refreshTokens: new PrismaRefreshTokenStore(
        prisma,
        new AuthenticationStorage(),
      ),
    }),
    { contracts: ['refreshTokens'], concurrent: true },
  );

  it.each(cases.map((c) => [c.name, c] as const))('%s', async (_name, c) => {
    await c.run();
  });
});
