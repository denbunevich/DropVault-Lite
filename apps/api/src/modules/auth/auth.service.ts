import type { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import type { PlayerDto } from '@dropvault/shared';
import type { Clock } from '../../core/clock';
import { AppError } from '../../core/errors';
import { AuthRepository } from './auth.repository';
import { generateSessionToken, hashSessionToken } from './session';

export class AuthService {
  private readonly repository: AuthRepository;
  private readonly clock: Clock;
  private readonly sessionTtlDays: number;

  constructor(deps: { db: PrismaClient; clock: Clock; sessionTtlDays: number }) {
    this.repository = new AuthRepository(deps.db);
    this.clock = deps.clock;
    this.sessionTtlDays = deps.sessionTtlDays;
  }

  async login(
    username: string,
    password: string,
  ): Promise<{ player: PlayerDto; token: string; expiresAt: Date }> {
    const player = await this.repository.findPlayerByUsername(username);
    if (!player) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid username or password');
    }

    const valid = await bcrypt.compare(password, player.passwordHash);
    if (!valid) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid username or password');
    }

    const token = generateSessionToken();
    const expiresAt = new Date(
      this.clock.now().getTime() + this.sessionTtlDays * 24 * 60 * 60 * 1000,
    );

    await this.repository.createSession({
      tokenHash: hashSessionToken(token),
      playerId: player.id,
      expiresAt,
    });

    return {
      player: { id: player.id, username: player.username },
      token,
      expiresAt,
    };
  }

  async authenticate(token: string): Promise<PlayerDto | null> {
    const tokenHash = hashSessionToken(token);
    const session = await this.repository.findSessionWithPlayer(tokenHash);

    if (!session) {
      return null;
    }

    const now = this.clock.now();
    if (session.expiresAt <= now) {
      await this.repository.deleteSession(session.id);
      return null;
    }

    return { id: session.player.id, username: session.player.username };
  }

  async logout(token: string): Promise<void> {
    await this.repository.deleteSessionsByTokenHash(hashSessionToken(token));
  }
}
