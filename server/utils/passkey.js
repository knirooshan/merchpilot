// Tenant setup passkeys: long, random, stored only as a hash, with expiry.
// PDPA s.10 (integrity and confidentiality)

const crypto = require("crypto");

const PASSKEY_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const HASH_PREFIX = "sha256:";

const normalize = (value) =>
  String(value || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");

// 20 hex characters (80 bits), shown as XXXXX-XXXXX-XXXXX-XXXXX
const generatePasskey = () => {
  const raw = crypto.randomBytes(10).toString("hex").toUpperCase();
  return raw.match(/.{1,5}/g).join("-");
};

const hashPasskey = (passkey) =>
  HASH_PREFIX +
  crypto.createHash("sha256").update(normalize(passkey)).digest("hex");

const safeEqual = (a, b) => {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};

/**
 * Check a typed passkey against the stored value. Older tenants may still
 * hold a plain passkey; those are compared directly.
 */
const verifyPasskey = (input, stored, expiresAt) => {
  if (!input || !stored) return false;
  if (expiresAt && new Date(expiresAt).getTime() < Date.now()) return false;
  if (String(stored).startsWith(HASH_PREFIX)) {
    return safeEqual(hashPasskey(input), stored);
  }
  return safeEqual(normalize(input), normalize(stored));
};

const newPasskeyFields = () => {
  const passkey = generatePasskey();
  return {
    passkey,
    setupPasskey: hashPasskey(passkey),
    setupPasskeyExpiresAt: new Date(Date.now() + PASSKEY_TTL_MS),
  };
};

module.exports = {
  generatePasskey,
  hashPasskey,
  verifyPasskey,
  newPasskeyFields,
  PASSKEY_TTL_MS,
};
