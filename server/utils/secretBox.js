// Encrypts integration secrets (SMTP passwords, API keys) at rest with
// AES-256-GCM. The key comes from SETTINGS_ENC_KEY. Without a key, values
// are stored as before so existing installs keep working.
// PDPA s.10 (integrity and confidentiality)

const crypto = require("crypto");

const PREFIX = "enc:v1:";
let warned = false;

const getKey = () => {
  const raw = process.env.SETTINGS_ENC_KEY;
  if (!raw) {
    if (!warned) {
      console.warn(
        "SETTINGS_ENC_KEY is not set: integration secrets are stored unencrypted.",
      );
      warned = true;
    }
    return null;
  }
  // Derive a fixed 32-byte key from whatever string is configured
  return crypto.createHash("sha256").update(raw).digest();
};

const isEncrypted = (value) =>
  typeof value === "string" && value.startsWith(PREFIX);

const encryptSecret = (value) => {
  if (!value || typeof value !== "string" || isEncrypted(value)) return value;
  const key = getKey();
  if (!key) return value;

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString("base64")}:${tag.toString("base64")}:${ciphertext.toString("base64")}`;
};

const decryptSecret = (value) => {
  if (!isEncrypted(value)) return value;
  const key = getKey();
  if (!key) {
    throw new Error("SETTINGS_ENC_KEY is required to read an encrypted secret");
  }
  const [ivB64, tagB64, dataB64] = value.slice(PREFIX.length).split(":");
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(ivB64, "base64"),
  );
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64")),
    decipher.final(),
  ]).toString("utf8");
};

// Paths inside Settings / SystemSettings documents that hold secrets
const SECRET_PATHS = [
  "smtp.pass",
  "wooCommerce.consumerSecret",
  "medusa.apiKey",
];

/**
 * Mongoose plugin: encrypt the listed secret paths before every save.
 */
const encryptSecretsPlugin = (schema) => {
  schema.pre("save", function () {
    for (const path of SECRET_PATHS) {
      if (!schema.path(path)) continue;
      const value = this.get(path, null, { getters: false });
      if (value && !isEncrypted(value)) {
        this.set(path, encryptSecret(value));
      }
    }
  });
};

module.exports = {
  encryptSecret,
  decryptSecret,
  isEncrypted,
  encryptSecretsPlugin,
  SECRET_PATHS,
};
