const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const userSchema = require("../models/User");

const m = new mongoose.Mongoose();
const User = m.model("UserHashTest", userSchema.clone());

const runPreSave = async (doc) => {
  const pres = User.schema.s.hooks._pres.get("save") || [];
  for (const hook of pres) {
    await hook.fn.call(doc, () => {});
  }
};

test("password is hashed when it changes", async () => {
  const user = new User({ name: "A", email: "a@example.com", password: "secret123" });
  await runPreSave(user);
  assert.notEqual(user.password, "secret123");
  assert.ok(await user.matchPassword("secret123"));
});

test("password hash is left alone when other fields change", async () => {
  const user = new User({ name: "A", email: "a@example.com", password: "secret123" });
  await runPreSave(user);
  const hash = user.password;
  // Simulate a loaded document where only the name changes
  user.$__reset();
  user.isNew = false;
  user.name = "B";
  await runPreSave(user);
  assert.equal(user.password, hash);
  assert.ok(await user.matchPassword("secret123"));
});
