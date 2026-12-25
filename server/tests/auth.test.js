const test = require("node:test");
const assert = require("node:assert/strict");
const {
  generatePasskey,
  hashPasskey,
  verifyPasskey,
  newPasskeyFields,
} = require("../utils/passkey");

test("passkeys are long and only their hash is stored", () => {
  const { passkey, setupPasskey, setupPasskeyExpiresAt } = newPasskeyFields();
  assert.match(passkey, /^[0-9A-F]{5}(-[0-9A-F]{5}){3}$/);
  assert.ok(setupPasskey.startsWith("sha256:"));
  assert.ok(!setupPasskey.includes(passkey));
  assert.ok(setupPasskeyExpiresAt > new Date());
  assert.ok(verifyPasskey(passkey, setupPasskey, setupPasskeyExpiresAt));
  // typed without dashes and in lower case still works
  assert.ok(
    verifyPasskey(passkey.replace(/-/g, "").toLowerCase(), setupPasskey, setupPasskeyExpiresAt),
  );
  assert.ok(!verifyPasskey(generatePasskey(), setupPasskey, setupPasskeyExpiresAt));
});

test("expired passkeys are refused and legacy plain passkeys still work", () => {
  const key = generatePasskey();
  assert.ok(!verifyPasskey(key, hashPasskey(key), new Date(Date.now() - 1000)));
  assert.ok(verifyPasskey("ab12cd34", "AB12CD34", undefined));
  assert.ok(!verifyPasskey("", "AB12CD34"));
});

test("tokens carry the tenant and token version", () => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret-test-secret";
  const jwt = require("jsonwebtoken");
  const { generateToken, tenantKeyFor } = require("../utils/authToken");
  const req = { tenant: { _id: "t1" } };
  const token = generateToken({ _id: "u1", tokenVersion: 3 }, req);
  const decoded = jwt.verify(token, process.env.JWT_SECRET);
  assert.equal(decoded.tid, "t1");
  assert.equal(decoded.tv, 3);
  assert.equal(tenantKeyFor({ isSuperAdmin: true }), "central");
});
