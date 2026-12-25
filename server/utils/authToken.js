// JWT helpers. Tokens carry the tenant they were issued for and the user's
// tokenVersion, so a token cannot be replayed on another tenant and can be
// revoked on logout or password change. PDPA s.10.

const jwt = require("jsonwebtoken");

const DEFAULT_EXPIRES_IN = "12h";

// "central" for the super admin app, otherwise the tenant id
const tenantKeyFor = (req) =>
  req.tenant ? req.tenant._id.toString() : req.isSuperAdmin ? "central" : null;

const generateToken = (user, req) =>
  jwt.sign(
    {
      id: user._id,
      tid: tenantKeyFor(req),
      tv: user.tokenVersion || 0,
    },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || DEFAULT_EXPIRES_IN },
  );

module.exports = { generateToken, tenantKeyFor };
