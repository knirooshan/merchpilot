// One-off clean-up: redact secrets that older versions wrote into
// ActivityLog records (passwords, passkeys, SMTP passwords, API keys,
// bank account numbers). Runs over the central DB and every tenant DB.
//
// Usage (from server/):  node scripts/redactActivityLogs.js
// Add --dry-run to only count the records that would change.

const { redact } = require("../utils/redact");

const DRY_RUN = process.argv.includes("--dry-run");

const cleanCollection = async (conn, label) => {
  const collection = conn.db.collection("activitylogs");
  const cursor = collection.find({}, { projection: { changes: 1, body: 1, query: 1, params: 1 } });
  let scanned = 0;
  let updated = 0;

  for await (const doc of cursor) {
    scanned += 1;
    const next = {
      changes: redact(doc.changes),
      body: redact(doc.body),
      query: redact(doc.query),
      params: redact(doc.params),
    };
    const changed = Object.keys(next).some(
      (key) => JSON.stringify(next[key]) !== JSON.stringify(doc[key]),
    );
    if (!changed) continue;
    updated += 1;
    if (!DRY_RUN) {
      const $set = {};
      for (const key of Object.keys(next)) {
        if (doc[key] !== undefined) $set[key] = next[key];
      }
      await collection.updateOne({ _id: doc._id }, { $set });
    }
  }

  console.log(
    `${label}: scanned ${scanned}, ${DRY_RUN ? "would update" : "updated"} ${updated}`,
  );
};

const run = async () => {
  await require("../config/env");
  const {
    connectCentralDB,
    getTenantConnection,
  } = require("../services/connectionManager");

  const central = await connectCentralDB();
  await cleanCollection(central, "central");

  const Tenant = central.model("Tenant");
  const tenants = await Tenant.find({}).select("_id subdomain");
  for (const tenant of tenants) {
    const conn = await getTenantConnection(tenant._id.toString());
    await cleanCollection(conn, `tenant ${tenant.subdomain}`);
    await conn.close();
  }

  await central.close();
};

run().catch((err) => {
  console.error("Redaction failed:", err);
  process.exit(1);
});
