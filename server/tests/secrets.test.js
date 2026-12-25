const test = require("node:test");
const assert = require("node:assert/strict");

test("secretBox round-trips with a key and passes through without one", () => {
  const prev = process.env.SETTINGS_ENC_KEY;
  delete require.cache[require.resolve("../utils/secretBox")];
  process.env.SETTINGS_ENC_KEY = "x".repeat(40);
  const { encryptSecret, decryptSecret, isEncrypted } = require("../utils/secretBox");

  const enc = encryptSecret("s3cret");
  assert.ok(isEncrypted(enc));
  assert.notEqual(enc, "s3cret");
  assert.equal(decryptSecret(enc), "s3cret");
  assert.equal(encryptSecret(enc), enc, "does not double-encrypt");
  assert.equal(decryptSecret("plain"), "plain");

  delete process.env.SETTINGS_ENC_KEY;
  assert.equal(encryptSecret("plain"), "plain");
  if (prev !== undefined) process.env.SETTINGS_ENC_KEY = prev;
});

test("sanitizeSettingsForClient hides secrets and admin-only sections", () => {
  const { sanitizeSettingsForClient, mergeSection } = require("../utils/settingsResponse");
  const doc = {
    storeName: "Shop",
    smtp: { host: "h", pass: "p" },
    wooCommerce: { url: "u", consumerKey: "ck", consumerSecret: "cs" },
    medusa: { url: "m", apiKey: "k" },
    bank: { accountNumber: "123" },
  };
  const admin = sanitizeSettingsForClient(doc, { isAdmin: true });
  assert.equal(admin.smtp.pass, "");
  assert.equal(admin.smtp.hasPass, true);
  assert.equal(admin.wooCommerce.consumerSecret, "");
  assert.equal(admin.medusa.apiKey, "");
  assert.equal(admin.bank.accountNumber, "123");

  const editor = sanitizeSettingsForClient(doc, { isAdmin: false });
  assert.equal(editor.smtp, undefined);
  assert.equal(editor.wooCommerce, undefined);
  assert.equal(editor.medusa, undefined);
  assert.equal(editor.storeName, "Shop");

  const merged = mergeSection({ host: "new", pass: "", hasPass: true }, doc.smtp, "smtp");
  assert.equal(merged.pass, "p", "blank password keeps the stored one");
  assert.equal(merged.host, "new");
  assert.equal(merged.hasPass, undefined);
});
