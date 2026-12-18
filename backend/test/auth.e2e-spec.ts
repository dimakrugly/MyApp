import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestDatabase } from './test-database.js';

// AppModule reads DATABASE_URL when it is imported: point it at this file's
// own database first.
const database = await createTestDatabase();
process.env.DATABASE_URL = database.url;
const { AppModule } = await import('../src/app.module.js');
const { configureApp } = await import('../src/app.setup.js');

async function createApp(): Promise<INestApplication<App>> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    // The default cost (~0.3 s, 128 MiB per hash) would dominate the suite.
    .overrideProvider(PasswordHasher)
    .useValue(new PasswordHasher({ logN: 10 }))
    .compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>();
  configureApp(app);
  await app.init();
  return app;
}

let app: INestApplication<App>;
let emailCounter = 0;
const uniqueEmail = () => `user${++emailCounter}-${Date.now()}@example.com`;
const password = 'correct horse battery';

beforeAll(async () => {
  app = await createApp();
});

afterAll(async () => {
  await app?.close();
  await database.drop();
});

async function register(email = uniqueEmail()) {
  const res = await request(app.getHttpServer())
    .post('/api/v1/auth/register')
    .send({ email, name: 'Test User', password })
    .expect(201);
  return { email, ...(res.body as AuthBody) };
}

interface AuthBody {
  user: { id: string; email: string; name: string };
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
}

describe('auth', () => {
  it('registers, returns both tokens, and the access token opens /me', async () => {
    const { email, user, accessToken, refreshToken, expiresIn } =
      await register();

    expect(user.email).toBe(email);
    expect(user).not.toHaveProperty('passwordHash');
    expect(refreshToken).toEqual(expect.any(String));
    expect(expiresIn).toBe(15 * 60);

    const me = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(me.body.user.id).toBe(user.id);
  });

  it('rejects a second account with the same email (409)', async () => {
    const { email } = await register();
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email, name: 'Someone Else', password })
      .expect(409);
  });

  it('signs in with the right password only (200 / 401)', async () => {
    const { email } = await register();

    const ok = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);
    expect(ok.body.refreshToken).toEqual(expect.any(String));

    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: 'wrong password!' })
      .expect(401);
  });

  it('answers 401 on /me without a token', async () => {
    await request(app.getHttpServer()).get('/api/v1/auth/me').expect(401);
  });

  it('rotates refresh tokens, and a reused one revokes the whole sign-in', async () => {
    const { refreshToken: first } = await register();

    const rotated = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: first })
      .expect(200);
    const second = rotated.body.refreshToken as string;
    expect(second).not.toBe(first);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${rotated.body.accessToken}`)
      .expect(200);

    // Replaying the spent token looks like theft: 401, and the newer token
    // from the same sign-in stops working too.
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: first })
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: second })
      .expect(401);
  });

  it('rejects an unknown refresh token and a missing one', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: 'not-a-real-token' })
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({})
      .expect(400);
  });

  it('logout revokes this device only; unknown tokens still get 204', async () => {
    const { email, refreshToken: phone } = await register();
    const tablet = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .send({ refreshToken: phone })
      .expect(204);
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: phone })
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: tablet.body.refreshToken })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .send({ refreshToken: 'not-a-real-token' })
      .expect(204);
  });

  it('logout-all revokes every device of the account', async () => {
    const { email, accessToken, refreshToken: phone } = await register();
    const tablet = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/logout-all')
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/v1/auth/logout-all')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(204);

    for (const refreshToken of [phone, tablet.body.refreshToken]) {
      await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .send({ refreshToken })
        .expect(401);
    }
  });
});

describe('auth rate limits', () => {
  it('limits sign-in attempts to 10 a minute per IP (429)', async () => {
    // Its own app, so the counters start at zero.
    const limited = await createApp();
    try {
      const attempt = () =>
        request(limited.getHttpServer())
          .post('/api/v1/auth/login')
          .send({ email: 'nobody@example.com', password: 'wrong password!' });
      for (let i = 0; i < 10; i++) {
        await attempt().expect(401);
      }
      const blocked = await attempt().expect(429);
      expect(blocked.headers['retry-after']).toBeDefined();
    } finally {
      await limited.close();
    }
  });
});
