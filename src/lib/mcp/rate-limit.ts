/**
 * In-memory sliding-window rate limiter for the MCP endpoint.
 * Keyed by token id; resets when the process restarts (good enough for a
 * single-user serverless deployment).
 */

export interface RateLimitRule {
  limit: number;
  windowMs: number;
}

export interface RateLimitVerdict {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export interface RateLimiter {
  check(key: string, nowMs?: number): RateLimitVerdict;
}

export const DEFAULT_MCP_RATE_LIMIT: RateLimitRule = {
  limit: 120,
  windowMs: 60_000,
};

export function createRateLimiter(
  rule: RateLimitRule = DEFAULT_MCP_RATE_LIMIT,
): RateLimiter {
  const hits = new Map<string, number[]>();

  const prune = (key: string, nowMs: number) => {
    const bucket = hits.get(key);
    if (!bucket) {
      return [];
    }
    const live = bucket.filter((at) => nowMs - at < rule.windowMs);
    if (live.length === 0) {
      hits.delete(key);
    } else {
      hits.set(key, live);
    }
    return live;
  };

  return {
    check(key: string, nowMs: number = Date.now()): RateLimitVerdict {
      const live = prune(key, nowMs);
      if (live.length >= rule.limit) {
        const oldest = live[0] ?? nowMs;
        const retryAfterMs = Math.max(0, rule.windowMs - (nowMs - oldest));
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)),
        };
      }
      hits.set(key, [...live, nowMs]);
      return {
        allowed: true,
        remaining: rule.limit - live.length - 1,
        retryAfterSeconds: 0,
      };
    },
  };
}
