// Basic security headers and a same-host CORS policy. PDPA s.10.

const securityHeaders = (req, res, next) => {
  res.set("X-Content-Type-Options", "nosniff");
  res.set("X-Frame-Options", "DENY");
  res.set("Referrer-Policy", "strict-origin-when-cross-origin");
  res.set("X-Permitted-Cross-Domain-Policies", "none");
  if (process.env.NODE_ENV === "production") {
    res.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
};

const parseAllowlist = () =>
  (process.env.CORS_ORIGINS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

const hostMatches = (host, pattern) => {
  if (pattern.startsWith("*.")) {
    const base = pattern.slice(2);
    return host === base || host.endsWith(`.${base}`);
  }
  return host === pattern;
};

/**
 * Allow a cross-origin request only when the Origin's hostname is the same
 * as the API host (covers the Vite dev server on another port) or matches
 * CORS_ORIGINS, e.g. "*.merchpilot.xyz,admin.example.com".
 */
const corsOptionsDelegate = (req, callback) => {
  const origin = req.headers.origin;
  if (!origin) return callback(null, { origin: false });

  let originHost;
  try {
    originHost = new URL(origin).hostname.toLowerCase();
  } catch {
    return callback(null, { origin: false });
  }

  const requestHost = String(req.headers.host || "")
    .split(":")[0]
    .toLowerCase();
  const allowed =
    originHost === requestHost ||
    parseAllowlist().some((pattern) => hostMatches(originHost, pattern));

  return callback(null, { origin: allowed });
};

module.exports = { securityHeaders, corsOptionsDelegate };
