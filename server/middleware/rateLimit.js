// Small in-memory rate limiter for sign-in and setup endpoints.
// Limits are per client IP and per route. PDPA s.10.

const buckets = new Map();

// Drop expired buckets now and then so the map does not grow without bound
setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}, 60 * 1000).unref();

const rateLimit = ({ windowMs = 15 * 60 * 1000, max = 10, name = "default" } = {}) =>
  (req, res, next) => {
    const now = Date.now();
    const key = `${name}|${req.hostname}|${req.ip}`;
    let bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;

    if (bucket.count > max) {
      const retryAfter = Math.ceil((bucket.resetAt - now) / 1000);
      res.set("Retry-After", String(retryAfter));
      return res.status(429).json({
        message: "Too many attempts. Please try again later.",
        code: "RATE_LIMITED",
      });
    }

    return next();
  };

module.exports = { rateLimit };
