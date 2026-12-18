import { Injectable } from '@nestjs/common';
import {
  AuthenticationStorage,
  type RefreshTokenRecord,
  type RefreshTokenStore,
} from '@nestjs/authentication';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';

/** Most expired families removed per sweep, so one save never does unbounded work. */
const SWEEP_BATCH = 500;

/**
 * Keeps refresh tokens in Postgres, so sign-ins survive restarts and work
 * across instances. The rules each method follows are on
 * `RefreshTokenStore`; `test/prisma-refresh-token.store.e2e-spec.ts` runs the
 * package's contract suite against this class.
 */
@Injectable()
export class PrismaRefreshTokenStore implements RefreshTokenStore {
  constructor(
    private readonly prisma: PrismaService,
    storage: AuthenticationStorage,
  ) {
    storage.registerSource({ refreshTokens: this });
  }

  async getRefreshToken(id: string): Promise<RefreshTokenRecord | undefined> {
    const row = await this.prisma.refreshToken.findUnique({ where: { id } });
    if (!row) {
      return undefined;
    }
    // Optional fields come back absent, never null.
    const { usedAt, claims, ...rest } = row;
    return {
      ...rest,
      ...(usedAt ? { usedAt } : {}),
      ...(claims !== null
        ? { claims: claims as Record<string, unknown> }
        : {}),
    };
  }

  async saveRefreshToken(record: RefreshTokenRecord): Promise<void> {
    await this.prisma.refreshToken.create({
      data: {
        id: record.id,
        familyId: record.familyId,
        userId: record.userId,
        createdAt: record.createdAt,
        expiresAt: record.expiresAt,
        familyExpiresAt: record.familyExpiresAt,
        usedAt: record.usedAt ?? null,
        claims: (record.claims as Prisma.InputJsonValue | undefined) ?? Prisma.DbNull,
      },
    });
    await this.sweep(record.createdAt);
  }

  async markRefreshTokenUsed(id: string, at: Date): Promise<boolean> {
    // One conditional write: of concurrent calls, exactly one updates the row.
    const { count } = await this.prisma.refreshToken.updateMany({
      where: { id, usedAt: null },
      data: { usedAt: at },
    });
    return count === 1;
  }

  async revokeRefreshTokenFamily(familyId: string): Promise<void> {
    await this.prisma.refreshTokenFamilyRevocation.createMany({
      data: [{ familyId }],
      skipDuplicates: true,
    });
  }

  async isRefreshTokenFamilyRevoked(familyId: string): Promise<boolean> {
    const row = await this.prisma.refreshTokenFamilyRevocation.findUnique({
      where: { familyId },
      select: { familyId: true },
    });
    return row !== null;
  }

  async revokeUserRefreshTokens(userId: string): Promise<void> {
    const families = await this.prisma.refreshToken.findMany({
      where: { userId },
      distinct: ['familyId'],
      select: { familyId: true },
    });
    if (families.length === 0) {
      return;
    }
    await this.prisma.refreshTokenFamilyRevocation.createMany({
      data: families,
      skipDuplicates: true,
    });
  }

  /**
   * Drops families past their absolute expiry, with their revocations, which
   * no longer matter once every token of the family has expired. `now` is
   * TokenService's clock (the new token's `createdAt`), not the database's.
   */
  private async sweep(now: Date): Promise<void> {
    const expired = await this.prisma.refreshToken.findMany({
      where: { familyExpiresAt: { lte: now } },
      distinct: ['familyId'],
      select: { familyId: true },
      take: SWEEP_BATCH,
    });
    if (expired.length === 0) {
      return;
    }
    const familyIds = expired.map(({ familyId }) => familyId);
    await this.prisma.$transaction([
      this.prisma.refreshToken.deleteMany({
        where: { familyId: { in: familyIds } },
      }),
      this.prisma.refreshTokenFamilyRevocation.deleteMany({
        where: { familyId: { in: familyIds } },
      }),
    ]);
  }
}
