// Redaction helpers for logs and audit trails.
// Keeps passwords, passkeys, tokens, API secrets and bank numbers out of
// ActivityLog records (PDPA s.10: integrity and confidentiality).

const SENSITIVE_KEYS = new Set(
  [
    "password",
    "confirmPassword",
    "newPassword",
    "currentPassword",
    "pass",
    "passkey",
    "setupPasskey",
    "token",
    "accessToken",
    "refreshToken",
    "consumerKey",
    "consumerSecret",
    "apiKey",
    "secret",
    "accountNumber",
    "authorization",
  ].map((k) => k.toLowerCase()),
);

// Large payloads that add nothing to an audit record
const BULKY_KEYS = new Map([
  ["pdfbase64", "[PDF Data]"],
  ["image", "[Image Data]"],
  ["logo", "[Logo Data]"],
  ["html", "[HTML]"],
  ["attachments", "[Attachments]"],
]);

const REDACTED = "***";
const MAX_DEPTH = 8;

const isPlainObject = (value) =>
  value !== null &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  !(value instanceof Date) &&
  !Buffer.isBuffer(value) &&
  // Mongoose ObjectId and similar
  typeof value.toHexString !== "function";

/**
 * Return a deep copy of `value` with sensitive keys replaced by "***".
 * Works on request bodies, query objects and audit `changes` maps.
 */
const redact = (value, depth = 0) => {
  if (depth > MAX_DEPTH) return "[Truncated]";

  if (Array.isArray(value)) {
    return value.map((item) => redact(item, depth + 1));
  }

  if (!isPlainObject(value)) return value;

  const source =
    typeof value.toObject === "function" ? value.toObject() : value;
  const out = {};

  for (const [key, val] of Object.entries(source)) {
    const lower = key.toLowerCase();
    // Dotted mongoose paths, e.g. "smtp.pass"
    const leaf = lower.split(".").pop();

    if (SENSITIVE_KEYS.has(lower) || SENSITIVE_KEYS.has(leaf)) {
      out[key] = val === undefined || val === null || val === "" ? val : REDACTED;
    } else if (BULKY_KEYS.has(lower)) {
      out[key] = val ? BULKY_KEYS.get(lower) : val;
    } else {
      out[key] = redact(val, depth + 1);
    }
  }

  return out;
};

/**
 * True if a mongoose path (e.g. "smtp.pass", "password") is sensitive.
 */
const isSensitivePath = (path) => {
  if (!path) return false;
  const parts = String(path).toLowerCase().split(".");
  return parts.some((p) => SENSITIVE_KEYS.has(p));
};

module.exports = { redact, isSensitivePath, REDACTED };
