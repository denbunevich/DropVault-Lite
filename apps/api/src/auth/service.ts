import type { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { type Clock } from '../clock';
import { type PlayerDto } from '@dropvault/shared';
import { AppError } from '../errors';
import { hashSessionToken, generateSessionToken } from './session';

const BCRYPT_COST = 10;

export class AuthService {
  private readonly db: PrismaClient;
  private readonly clock: Clock;
  private readonly sessionTtlDays: number;

  constructor(deps: { db: PrismaClient; clock: Clock; sessionTtlDays: number }) {
    this.db = deps.db;
    this.clock = deps.clock;
    this.sessionTtlDays = deps.sessionTtlDays;
  }

  async login(username: string, password: string): Promise<{ player: PlayerDto; token: string; expiresAt: Date }> {
    const player = await this.db.player.findUnique({ where: { username } });
    if (!player) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid username or password');
    }

    const valid = await bcrypt.compare(password, player.passwordHash);
    if (!valid) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid username or password');
    }

    const token = generateSessionToken();
    const expiresAt = new Date(this.clock.now().getTime() + this.sessionTtlDays * 24 * 60 * 60 * 1000);

    await this.db.session.create({
      data: {
        tokenHash: hashSessionToken(token),
        playerId: player.id,
        expiresAt,
      },
    });

    return {
      player: { id: player.id, username: player.username },
      token,
      expiresAt,
    };
  }

  async authenticate(token: string): Promise<PlayerDto | null> {
    const tokenHash = hashSessionToken(token);
    const session = await this.db.session.findUnique({
      where: { tokenHash },
      include: { player: true },
    });

    if (!session) {
      return null;
    }

    const now = this.clock.now();
    if (session.expiresAt <= now) {
      await this.db.session.delete({ where: { id: session.id } });
      return null;
    }

    return { id: session.player.id, username: session.player.username };
  }

  async logout(token: string): Promise<void> {
    const tokenHash = hashSessionToken(token);
    await this.db.session.deleteMany({ where: { tokenHash } });
  }
}