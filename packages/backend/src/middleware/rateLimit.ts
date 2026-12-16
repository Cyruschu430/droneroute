import rateLimit from "express-rate-limit";
import { getDb } from "../models/db.js";

interface StoreOptions {
  windowMs: number;
}
interface ClientInfo {
  totalHits: number;
  resetTime: Date;
}

/**
 * SQLite-backed fixed-window store so rate limits survive restarts and keep
 * single-node deployments honest. Falls back to an in-process Map if the DB
 * is unavailable (e.g. unit tests that never initialise the database).
 * ponytail: fixed window, single process — move to Redis if we ever run
 * multiple app instances behind a load balancer.
 */
class SqliteRateStore {
  localKeys = true;
  windowMs = 60_000;
  private fallback = new Map<string, { count: number; resetAt: number }>();
  private tableReady = false;

  init(options: StoreOptions) {
    this.windowMs = options.windowMs;
  }

  private db() {
    const db = getDb();
    if (!this.tableReady) {
      db.exec(
        "CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, reset_at INTEGER NOT NULL)",
      );
      this.tableReady = true;
    }
    return db;
  }

  async get(key: string): Promise<ClientInfo | undefined> {
    const now = Date.now();
    try {
      const row = this.db()
        .prepare("SELECT count, reset_at FROM rate_limits WHERE key = ?")
        .get(key) as { count: number; reset_at: number } | undefined;
      if (!row || row.reset_at <= now) return undefined;
      return { totalHits: row.count, resetTime: new Date(row.reset_at) };
    } catch {
      const f = this.fallback.get(key);
      if (!f || f.resetAt <= now) return undefined;
      return { totalHits: f.count, resetTime: new Date(f.resetAt) };
    }
  }

  async increment(key: string): Promise<ClientInfo> {
    const now = Date.now();
    try {
      const db = this.db();
      const row = db
        .prepare("SELECT count, reset_at FROM rate_limits WHERE key = ?")
        .get(key) as { count: number; reset_at: number } | undefined;
      let count = 1;
      let resetAt = now + this.windowMs;
      if (row && row.reset_at > now) {
        count = row.count + 1;
        resetAt = row.reset_at;
      }
      db.prepare(
        "INSERT INTO rate_limits (key, count, reset_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET count = excluded.count, reset_at = excluded.reset_at",
      ).run(key, count, resetAt);
      if (Math.random() < 0.005) {
        db.prepare("DELETE FROM rate_limits WHERE reset_at <= ?").run(now);
      }
      return { totalHits: count, resetTime: new Date(resetAt) };
    } catch {
      const f = this.fallback.get(key);
      let count = 1;
      let resetAt = now + this.windowMs;
      if (f && f.resetAt > now) {
        count = f.count + 1;
        resetAt = f.resetAt;
      }
      this.fallback.set(key, { count, resetAt });
      return { totalHits: count, resetTime: new Date(resetAt) };
    }
  }

  async decrement(key: string): Promise<void> {
    try {
      this.db()
        .prepare("UPDATE rate_limits SET count = MAX(count - 1, 0) WHERE key = ?")
        .run(key);
    } catch {
      const f = this.fallback.get(key);
      if (f) f.count = Math.max(0, f.count - 1);
    }
  }

  async resetKey(key: string): Promise<void> {
    try {
      this.db().prepare("DELETE FROM rate_limits WHERE key = ?").run(key);
    } catch {
      this.fallback.delete(key);
    }
  }

  async resetAll(): Promise<void> {
    try {
      this.db().prepare("DELETE FROM rate_limits").run();
    } catch {
      this.fallback.clear();
    }
  }
}

/** Global rate limiter — 100 requests per minute per IP. */
export const globalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests, please try again later" },
  store: new SqliteRateStore() as never,
});

/** Strict rate limiter for expensive endpoints — 10 requests per minute per IP. */
export const strictLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests, please try again later" },
  store: new SqliteRateStore() as never,
});

/**
 * Airspace rate limiter — 30 requests per minute per IP. Tighter than the
 * global limit because these requests proxy external (rate-limited) airspace
 * providers, but generous enough for normal map panning (the frontend pads and
 * caches bounds, so legitimate roaming stays well under this).
 */
export const airspaceLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests, please try again later" },
  store: new SqliteRateStore() as never,
});

/**
 * Auth rate limiter — guards credential endpoints against brute force.
 * 10 failed attempts per 15 minutes per IP. Successful requests are not
 * counted, so legitimate users who sign in correctly are never throttled.
 */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: "Too many attempts, please try again later" },
  store: new SqliteRateStore() as never,
});
