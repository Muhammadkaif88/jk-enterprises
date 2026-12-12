// Small in-memory failure limiter. On serverless hosting each instance keeps its own counters,
// so this slows guessing down but is not a hard global limit.
export function createLimiter({ windowMs, max }) {
  const entries = new Map();

  function prune(now) {
    if (entries.size < 5000) return;
    for (const [key, entry] of entries) {
      if (entry.resetAt <= now) entries.delete(key);
    }
  }

  return {
    isBlocked(key, now = Date.now()) {
      const entry = entries.get(key);
      return Boolean(entry && entry.resetAt > now && entry.count >= max);
    },
    recordFailure(key, now = Date.now()) {
      prune(now);
      const entry = entries.get(key);
      if (!entry || entry.resetAt <= now) {
        entries.set(key, { count: 1, resetAt: now + windowMs });
      } else {
        entry.count += 1;
      }
    },
    clear(key) {
      entries.delete(key);
    }
  };
}

export function clientIp(req) {
  const forwarded = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return forwarded || req.socket?.remoteAddress || "unknown";
}
