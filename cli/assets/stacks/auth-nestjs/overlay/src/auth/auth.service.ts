import { randomUUID } from 'node:crypto';
import { ConflictException, ForbiddenException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import { PrismaService } from '../prisma/prisma.service';
import { LoginLimit } from './login-limit';
import { newRefreshToken, REFRESH_SECONDS, signAccess, tokenHash, userIdOf, type Tokens } from './tokens';

export type User = { id: number; email: string };

type Database = Pick<PrismaService, 'refreshToken'>;
type Transaction = Database & Pick<PrismaService, '$queryRaw'>;

// Held until the transaction ends, so that a session is not ended while a refresh of it is storing its new token:
// that token would not be seen, and would stay usable. NO KEY UPDATE lets a sign-in of the same user go on.
const lockUser = (database: Transaction, id: number) => database.$queryRaw`SELECT 1 FROM users WHERE id = ${id} FOR NO KEY UPDATE`;

// The same answer for an unknown email and a wrong password, so neither tells which accounts exist.
const refused = () => new UnauthorizedException('Invalid email or password');
const expired = () => new UnauthorizedException('Sign in again');

@Injectable()
export class AuthService {
  private readonly logger = new Logger('Auth');
  // Compared against for an unknown email, so that it takes as long as a wrong password.
  private readonly dummy = hash(randomUUID());

  constructor(
    private readonly prisma: PrismaService,
    private readonly limit: LoginLimit,
  ) {
    // Read now, so a missing secret stops the start-up instead of the first sign-in.
    signAccess(1);
  }

  async register(email: string, password: string): Promise<User & Tokens> {
    if (process.env.AUTH_REGISTRATION === 'closed') throw new ForbiddenException('Creating accounts is turned off');
    const passwordHash = await hash(password);
    let id: number;
    try {
      ({ id } = await this.prisma.user.create({ data: { email, passwordHash } }));
    } catch (error) {
      // The unique index decides, so two requests at once cannot both create the account.
      if ((error as { code?: string }).code === 'P2002') throw new ConflictException('This email already has an account');
      throw error;
    }
    return { id, email, ...(await this.issue(id, randomUUID(), this.prisma)) };
  }

  async login(email: string, password: string, address: string): Promise<User & Tokens> {
    const key = `${address} ${email}`;
    this.limit.attempt(key);
    const user = await this.prisma.user.findUnique({ where: { email } });
    const matches = await verify(user?.passwordHash ?? (await this.dummy), password);
    if (!user || !matches) {
      // Neither the email nor the password is logged.
      this.logger.warn('Sign-in refused');
      throw refused();
    }
    this.limit.reset(key);
    return { id: user.id, email: user.email, ...(await this.issue(user.id, randomUUID(), this.prisma)) };
  }

  /** Exchanges a refresh token for new tokens. Each one works once. */
  async refresh(token: string | undefined): Promise<Tokens> {
    const found = token ? await this.prisma.refreshToken.findUnique({ where: { tokenHash: tokenHash(token) } }) : null;
    if (!found) throw expired();
    const tokens = await this.prisma.$transaction(async (database) => {
      await lockUser(database, found.userId);
      // Only one of two requests with the same token changes the row.
      const { count } = await database.refreshToken.updateMany({
        where: { id: found.id, revokedAt: null, expiresAt: { gt: new Date() } },
        data: { revokedAt: new Date() },
      });
      return count === 1 ? this.issue(found.userId, found.familyId, database) : undefined;
    });
    if (tokens) return tokens;
    if (found.expiresAt > new Date()) {
      // Used before: someone else holds a copy, so the whole session ends.
      this.logger.warn(`A used refresh token was sent again; the session of user ${found.userId} is revoked`);
      await this.revoke(found);
    }
    throw expired();
  }

  async logout(token: string | undefined): Promise<void> {
    if (!token) return;
    const found = await this.prisma.refreshToken.findUnique({ where: { tokenHash: tokenHash(token) } });
    if (found) await this.revoke(found);
  }

  /** Who an access token belongs to; nobody once the account is gone. */
  async userOf(accessToken: string | undefined): Promise<User | undefined> {
    const id = accessToken ? userIdOf(accessToken) : undefined;
    if (id === undefined) return undefined;
    const user = await this.prisma.user.findUnique({ where: { id } });
    return user ? { id: user.id, email: user.email } : undefined;
  }

  private async revoke({ userId, familyId }: { userId: number; familyId: string }): Promise<void> {
    await this.prisma.$transaction(async (database) => {
      await lockUser(database, userId);
      await database.refreshToken.updateMany({ where: { familyId, revokedAt: null }, data: { revokedAt: new Date() } });
    });
  }

  private async issue(userId: number, familyId: string, database: Database): Promise<Tokens> {
    const refreshToken = newRefreshToken();
    const expiresAt = new Date(Date.now() + REFRESH_SECONDS * 1000);
    await database.refreshToken.create({ data: { userId, familyId, expiresAt, tokenHash: tokenHash(refreshToken) } });
    return { accessToken: signAccess(userId), refreshToken };
  }
}
