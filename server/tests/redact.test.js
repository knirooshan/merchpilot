const test = require("node:test");
const assert = require("node:assert/strict");
const { redact, isSensitivePath } = require("../utils/redact");

test("redact masks nested passwords, passkeys and secrets", () => {
  const out = redact({
    passkey: "ABCD1234",
    user: { name: "A", email: "a@example.com", password: "hunter2" },
    smtp: { host: "smtp.example.com", pass: "s3cret" },
    wooCommerce: { url: "https://x", consumerSecret: "cs_1" },
    bank: { bankName: "B", accountNumber: "123" },
    list: [{ token: "t" }],
  });
  assert.equal(out.passkey, "***");
  assert.equal(out.user.password, "***");
  assert.equal(out.user.email, "a@example.com");
  assert.equal(out.smtp.pass, "***");
  assert.equal(out.smtp.host, "smtp.example.com");
  assert.equal(out.wooCommerce.consumerSecret, "***");
  assert.equal(out.bank.accountNumber, "***");
  assert.equal(out.list[0].token, "***");
});

test("redact leaves empty values alone and does not mutate input", () => {
  const input = { password: "", smtp: { pass: "x" } };
  const out = redact(input);
  assert.equal(out.password, "");
  assert.equal(input.smtp.pass, "x");
});

test("isSensitivePath matches dotted mongoose paths", () => {
  assert.ok(isSensitivePath("password"));
  assert.ok(isSensitivePath("smtp.pass"));
  assert.ok(isSensitivePath("medusa.apiKey"));
  assert.ok(!isSensitivePath("storeName"));
});
