// Erases tenants whose deletion grace period has passed: drops the tenant
// database, removes its uploads folder and deletes the tenant record.
// PDPA s.9 (retention) and s.22 (processor returns or erases data at the
// end of the service).

const fs = require("fs/promises");
const path = require("path");
const { getCentralConnection, getTenantConnection } = require("./connectionManager");

const PURGE_GRACE_DAYS =
  Number(process.env.TENANT_PURGE_GRACE_DAYS) > 0
    ? Number(process.env.TENANT_PURGE_GRACE_DAYS)
    : 30;

const UPLOADS_ROOT = path.resolve(__dirname, "..", "uploads");
const SAFE_SEGMENT = /^[a-z0-9][a-z0-9_-]*$/i;

const removeUploads = async (segment) => {
  if (!segment || !SAFE_SEGMENT.test(segment)) return;
  const target = path.resolve(UPLOADS_ROOT, segment);
  // Never touch anything outside uploads/, or uploads/ itself
  if (path.dirname(target) !== UPLOADS_ROOT) return;
  await fs.rm(target, { recursive: true, force: true });
};

const purgeTenant = async (tenant) => {
  const tenantId = tenant._id.toString();
  const conn = await getTenantConnection(tenantId);
  await conn.dropDatabase();
  await conn.close();

  // Media uploads are stored under the subdomain, or the id as a fallback
  await removeUploads(tenant.subdomain);
  await removeUploads(tenantId);

  const Tenant = getCentralConnection().model("Tenant");
  await Tenant.deleteOne({ _id: tenant._id });
  console.log(`Tenant ${tenant.subdomain} erased after deletion grace period`);
};

let running = false;

const purgeDueTenants = async () => {
  if (running) return;
  running = true;
  try {
    const Tenant = getCentralConnection().model("Tenant");
    const due = await Tenant.find({ scheduledPurgeAt: { $lte: new Date() } });
    for (const tenant of due) {
      try {
        await purgeTenant(tenant);
      } catch (error) {
        console.error(`Failed to erase tenant ${tenant.subdomain}:`, error);
      }
    }
  } catch (error) {
    console.error("Tenant purge check failed:", error);
  } finally {
    running = false;
  }
};

const initTenantPurge = () => {
  // Check every 6 hours
  setInterval(purgeDueTenants, 6 * 60 * 60 * 1000).unref();
};

module.exports = { initTenantPurge, purgeDueTenants, PURGE_GRACE_DAYS };
