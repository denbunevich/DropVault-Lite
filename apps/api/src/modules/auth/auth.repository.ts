import type { Player, PrismaClient, Session } from '@prisma/client';

export class AuthRepository {
  private readonly db: PrismaClient;

  constructor(db: PrismaClient) {
    this.db = db;
  }

  findPlayerByUsername(username: string): Promise<Player | null> {
    return this.db.player.findUnique({ where: { username } });
  }

  async createSession(input: {
    tokenHash: string;
    playerId: string;
    expiresAt: Date;
  }): Promise<void> {
    await this.db.session.create({ data: input });
  }

  findSessionWithPlayer(tokenHash: string): Promise<(Session & { player: Player }) | null> {
    return this.db.session.findUnique({
      where: { tokenHash },
      include: { player: true },
    });
  }

  async deleteSession(id: string): Promise<void> {
    await this.db.session.delete({ where: { id } });
  }

  async deleteSessionsByTokenHash(tokenHash: string): Promise<void> {
    await this.db.session.deleteMany({ where: { tokenHash } });
  }
}
