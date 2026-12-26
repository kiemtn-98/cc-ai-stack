import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

export const ATTEMPTS = 10;
const WINDOW_MS = 15 * 60 * 1000;
const MAX_KEYS = 10_000;

// Kept in the memory of one process: with more than one instance, each counts on its own.
@Injectable()
export class LoginLimit {
  private readonly entries = new Map<string, { count: number; until: number }>();

  /** Counted before the password is checked, so attempts sent at once are counted too. */
  attempt(key: string, now = Date.now()): void {
    let entry = this.entries.get(key);
    if (!entry || entry.until <= now) {
      this.prune(now);
      this.entries.set(key, (entry = { count: 0, until: now + WINDOW_MS }));
    }
    if (entry.count >= ATTEMPTS) throw new HttpException('Too many attempts, try again later', HttpStatus.TOO_MANY_REQUESTS);
    entry.count += 1;
  }

  reset(key: string): void {
    this.entries.delete(key);
  }

  // Keeps made-up emails from filling the memory: expired ones go first, then the oldest.
  private prune(now: number): void {
    if (this.entries.size < MAX_KEYS) return;
    for (const [key, entry] of this.entries) if (entry.until <= now) this.entries.delete(key);
    for (const key of this.entries.keys()) {
      if (this.entries.size < MAX_KEYS) return;
      this.entries.delete(key);
    }
  }
}
