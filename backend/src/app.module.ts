import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthenticationModule } from '@nestjs/authentication';
import { createObserveModule } from '@nestjs/observe';
import { envSchema } from './config/env.schema.js';
import { DatabaseModule } from './database/database.module.js';
import { AuthModule } from './auth/auth.module.js';
import { HealthModule } from './health/health.module.js';
import { RateLimitModule } from './rate-limit/rate-limit.module.js';
import './auth/auth.types.js';
import {
  ACCESS_TOKEN_TTL,
  REFRESH_TOKEN_ABSOLUTE_TTL,
  REFRESH_TOKEN_TTL,
} from './auth/token-lifetimes.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    // Distributed tracing, auto-correlated logs, request/job metrics, error
    // telemetry, alarms, and more — out of the box. Sign up at https://observe.nestjs.com,
    // then run `npx @nestjs/observe link` to write your key pair into .env.
    ObserveModule.forRoot({
      enabled: Boolean(
        process.env.OBSERVE_APP_KEY && process.env.OBSERVE_APP_SECRET,
      ),
      appKey: process.env.OBSERVE_APP_KEY ?? '',
      appSecret: process.env.OBSERVE_APP_SECRET ?? '',
      serviceId: 'backend',
      http: { ignore: ['/health', '/ready'] },
    }),
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: envSchema,
    }),
    DatabaseModule,
    AuthenticationModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        accessToken: {
          key: config.getOrThrow<string>('JWT_SECRET'),
          ttl: ACCESS_TOKEN_TTL,
          issuer: 'myapp-api',
          audience: 'myapp-mobile',
        },
        // Stored by PrismaRefreshTokenStore (AuthModule).
        refreshToken: {
          ttl: REFRESH_TOKEN_TTL,
          absoluteTtl: REFRESH_TOKEN_ABSOLUTE_TTL,
        },
      }),
    }),
    RateLimitModule,
    AuthModule,
    HealthModule,
  ],
})
export class AppModule {}
