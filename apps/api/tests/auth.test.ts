import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { db, resetDb } from './db';
import { createPlayer, createPlayerWithSession } from './factories';

describe('Auth', () => {
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeEach(async () => {
    await resetDb();
    app = await buildApp({ db });
  });

  it('logs in a seeded player and rejects a bad password', async () => {
    const { password } = await createPlayer(db, { username: 'alice' });
    const ok = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'alice', password },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().player.username).toBe('alice');
    expect(ok.headers['set-cookie']).toContain('dv_session=');
    const bad = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'alice', password: 'wrong' },
    });
    expect(bad.statusCode).toBe(401);
    expect(bad.json().error.code).toBe('INVALID_CREDENTIALS');
  });

  it('returns the current player only with a valid session cookie', async () => {
    const { player, token } = await createPlayerWithSession(db, 'bob');
    expect((await app.inject({ url: '/api/auth/me' })).statusCode).toBe(401);
    const me = await app.inject({ url: '/api/auth/me', cookies: { dv_session: token } });
    expect(me.statusCode).toBe(200);
    expect(me.json().player.id).toBe(player.id);
  });

  it('logout invalidates the session', async () => {
    const { token } = await createPlayerWithSession(db, 'carol');
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/auth/logout',
          cookies: { dv_session: token },
        })
      ).statusCode
    ).toBe(204);
    expect(
      (await app.inject({ url: '/api/auth/me', cookies: { dv_session: token } })).statusCode
    ).toBe(401);
  });
});