const WINDOW_MS = 60_000;
const PRUNE_THRESHOLD = 1000;

function getClientIp(req) {
  const nfIp = req.headers?.["x-nf-client-connection-ip"];
  return (
    (typeof nfIp === "string" && nfIp.trim()) ||
    req.ip ||
    req.socket?.remoteAddress ||
    "unknown"
  );
}

/** Fixed-window limiter, pruned lazily so no background timer keeps the instance awake. */
export function createRateLimiter() {
  const buckets = new Map();

  function isAllowed(key, maxPerMinute) {
    const now = Date.now();
    if (buckets.size > PRUNE_THRESHOLD) {
      for (const [k, v] of buckets) {
        if (now >= v.resetAt) buckets.delete(k);
      }
    }
    const entry = buckets.get(key);
    if (!entry || now >= entry.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + WINDOW_MS });
      return true;
    }
    if (entry.count >= maxPerMinute) return false;
    entry.count += 1;
    return true;
  }

  return function limit(bucketPrefix, maxPerMinute, message) {
    return (req, res, next) => {
      if (isAllowed(`${bucketPrefix}:${getClientIp(req)}`, maxPerMinute)) {
        return next();
      }
      return res.status(429).json({ error: message });
    };
  };
}
