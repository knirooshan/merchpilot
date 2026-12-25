// Shapes Settings / SystemSettings documents before they leave the API, so
// secrets never reach the browser. PDPA s.7 and s.10.

const SECRET_FIELDS = [
  { section: "smtp", field: "pass", flag: "hasPass" },
  { section: "wooCommerce", field: "consumerSecret", flag: "hasConsumerSecret" },
  { section: "medusa", field: "apiKey", flag: "hasApiKey" },
];

// Integration sections only admins need to see at all
const ADMIN_ONLY_SECTIONS = ["smtp", "wooCommerce", "medusa"];

const toPlain = (doc) =>
  doc && typeof doc.toObject === "function" ? doc.toObject() : { ...(doc || {}) };

/**
 * Remove secret values and replace them with "has..." flags.
 * Non-admin users do not receive integration sections at all.
 */
const sanitizeSettingsForClient = (doc, { isAdmin = false } = {}) => {
  const out = toPlain(doc);

  for (const { section, field, flag } of SECRET_FIELDS) {
    if (!out[section]) continue;
    out[section] = { ...out[section] };
    out[section][flag] = Boolean(out[section][field]);
    out[section][field] = "";
  }

  if (!isAdmin) {
    for (const section of ADMIN_ONLY_SECTIONS) delete out[section];
  }

  return out;
};

/**
 * Merge an incoming settings section with the stored one. A secret is only
 * replaced when a new non-empty value is sent, so the client never needs to
 * hold the old value.
 */
const mergeSection = (incoming, existing, section) => {
  if (!incoming) return existing;
  const base = toPlain(existing);
  const merged = { ...base, ...incoming };
  for (const { section: s, field, flag } of SECRET_FIELDS) {
    if (s !== section) continue;
    if (!incoming[field]) merged[field] = base[field] || "";
    delete merged[flag];
  }
  return merged;
};

module.exports = { sanitizeSettingsForClient, mergeSection };
