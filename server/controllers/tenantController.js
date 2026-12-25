const { getCentralConnection } = require("../services/connectionManager");
const { sendTenantWelcomeEmail } = require("../services/emailService");
const { newPasskeyFields } = require("../utils/passkey");
const { PURGE_GRACE_DAYS } = require("../services/tenantPurgeService");

// Helper to get Tenant model from Central DB
const getTenantModel = () => {
  const conn = getCentralConnection();
  return conn.model("Tenant");
};

// @desc    Get all tenants (with optional search, status filter, and pagination)
// @route   GET /api/tenants
// @access  Super Admin
const getTenants = async (req, res) => {
  try {
    const Tenant = getTenantModel();
    const {
      search,
      status,
      page,
      limit,
      pageNumber,
      pageSize,
      paginate,
    } = req.query;

    const isPaginated =
      page !== undefined ||
      pageNumber !== undefined ||
      limit !== undefined ||
      pageSize !== undefined ||
      paginate === "true";

    const filter = {};

    if (search && search.trim()) {
      const searchRegex = { $regex: search.trim(), $options: "i" };
      filter.$or = [
        { name: searchRegex },
        { subdomain: searchRegex },
        { email: searchRegex },
        { dbName: searchRegex },
      ];
    }

    if (status && status !== "all") {
      if (status === "active") filter.isActive = true;
      if (status === "inactive") filter.isActive = false;
    }

    if (!isPaginated) {
      const tenants = await Tenant.find(filter).sort({ createdAt: -1 });
      return res.json(tenants);
    }

    const currentPage = Math.max(1, Number(page || pageNumber) || 1);
    const perPage = Math.max(1, Number(limit || pageSize) || 15);

    const total = await Tenant.countDocuments(filter);
    const tenants = await Tenant.find(filter)
      .sort({ createdAt: -1 })
      .limit(perPage)
      .skip((currentPage - 1) * perPage);

    res.json({
      data: tenants,
      total,
      page: currentPage,
      pages: Math.ceil(total / perPage),
      limit: perPage,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get tenant by ID
// @route   GET /api/tenants/:id
// @access  Super Admin
const getTenantById = async (req, res) => {
  try {
    const Tenant = getTenantModel();
    const tenant = await Tenant.findById(req.params.id);
    if (!tenant) {
      return res.status(404).json({ message: "Tenant not found" });
    }
    res.json(tenant);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Create a tenant
// @route   POST /api/tenants
// @access  Super Admin
const createTenant = async (req, res) => {
  try {
    const Tenant = getTenantModel();
    const { name, subdomain, email } = req.body;

    // Check if subdomain exists
    const existingTenant = await Tenant.findOne({ subdomain });
    if (existingTenant) {
      return res.status(400).json({ message: "Subdomain already taken" });
    }

    // Generate Passkey (only its hash is stored)
    const {
      passkey: setupPasskey,
      setupPasskey: setupPasskeyHash,
      setupPasskeyExpiresAt,
    } = newPasskeyFields();

    const tenant = new Tenant({
      name,
      subdomain: subdomain.toLowerCase(),
      dbName: `tenant_${subdomain.toLowerCase()}`,
      email,
      setupPasskey: setupPasskeyHash,
      setupPasskeyExpiresAt,
      isSetupComplete: false,
    });

    const createdTenant = await tenant.save();

    // Send Welcome Email
    try {
      await sendTenantWelcomeEmail(email, name, subdomain, setupPasskey);
    } catch (emailError) {
      console.error("Failed to send welcome email:", emailError);
      // Don't fail the request, just log it.
      // In a production app, we might want to alert admin.
    }

    const tenantData = createdTenant.toObject();
    delete tenantData.setupPasskeyExpiresAt;
    res.status(201).json({
      ...tenantData,
      // Shown once to the super admin in case the email does not arrive
      setupPasskey,
    });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// @desc    Update a tenant
// @route   PUT /api/tenants/:id
// @access  Super Admin
const updateTenant = async (req, res) => {
  try {
    const Tenant = getTenantModel();
    const { name, email, isActive } = req.body;

    const tenant = await Tenant.findById(req.params.id);
    if (!tenant) {
      return res.status(404).json({ message: "Tenant not found" });
    }

    if (name) tenant.name = name;
    if (email) tenant.email = email;
    if (isActive !== undefined) tenant.isActive = isActive;

    const updatedTenant = await tenant.save();
    res.json(updatedTenant);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// @desc    Generate new passkey for tenant
// @route   POST /api/tenants/:id/passkey
// @access  Super Admin
const generatePasskey = async (req, res) => {
  try {
    const Tenant = getTenantModel();
    const tenant = await Tenant.findById(req.params.id);
    if (!tenant) {
      return res.status(404).json({ message: "Tenant not found" });
    }

    const {
      passkey: setupPasskey,
      setupPasskey: setupPasskeyHash,
      setupPasskeyExpiresAt,
    } = newPasskeyFields();
    tenant.setupPasskey = setupPasskeyHash;
    tenant.setupPasskeyExpiresAt = setupPasskeyExpiresAt;
    // We might want to reset setupComplete? No, maybe just for re-onboarding?
    // Usually this is for initial lookup if lost.

    await tenant.save();

    // Send Passkey Reset Email
    try {
      const { sendPasskeyResetEmail } = require("../services/emailService");
      await sendPasskeyResetEmail(
        tenant.email,
        tenant.name,
        tenant.subdomain,
        setupPasskey
      );
    } catch (emailError) {
      console.error("Failed to send passkey reset email:", emailError);
      // Continue, as passkey was generated successfully
    }

    res.json({ setupPasskey });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Delete a tenant
// @route   DELETE /api/tenants/:id
// @access  Super Admin
const deleteTenant = async (req, res) => {
  try {
    const Tenant = getTenantModel();
    const tenant = await Tenant.findById(req.params.id);

    if (!tenant) {
      return res.status(404).json({ message: "Tenant not found" });
    }

    // The tenant is locked now and its database and uploads are erased
    // after the grace period, so its data is not kept forever.
    const purgeAt = new Date(
      Date.now() + PURGE_GRACE_DAYS * 24 * 60 * 60 * 1000,
    );
    tenant.isActive = false;
    tenant.scheduledPurgeAt = purgeAt;
    await tenant.save();

    res.json({
      message: `Tenant locked. Its data will be erased on ${purgeAt.toISOString().slice(0, 10)}.`,
      scheduledPurgeAt: purgeAt,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Cancel a scheduled tenant deletion
// @route   POST /api/tenants/:id/restore
// @access  Super Admin
const restoreTenant = async (req, res) => {
  try {
    const Tenant = getTenantModel();
    const tenant = await Tenant.findById(req.params.id);
    if (!tenant) {
      return res.status(404).json({ message: "Tenant not found" });
    }
    tenant.scheduledPurgeAt = null;
    tenant.isActive = true;
    await tenant.save();
    res.json({ message: "Tenant deletion cancelled", tenant });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Resend welcome email to tenant
// @route   POST /api/tenants/:id/resend-welcome
// @access  Super Admin
const resendWelcomeEmail = async (req, res) => {
  try {
    const Tenant = getTenantModel();
    const tenant = await Tenant.findById(req.params.id);

    if (!tenant) {
      return res.status(404).json({ message: "Tenant not found" });
    }

    if (tenant.isSetupComplete) {
      return res
        .status(400)
        .json({ message: "Tenant setup is already complete" });
    }

    // Passkeys are stored as hashes, so a resend issues a fresh passkey
    const {
      passkey: setupPasskey,
      setupPasskey: setupPasskeyHash,
      setupPasskeyExpiresAt,
    } = newPasskeyFields();
    tenant.setupPasskey = setupPasskeyHash;
    tenant.setupPasskeyExpiresAt = setupPasskeyExpiresAt;
    await tenant.save();

    await sendTenantWelcomeEmail(
      tenant.email,
      tenant.name,
      tenant.subdomain,
      setupPasskey
    );

    res.json({
      message:
        "Welcome email sent with a new passkey. The previous passkey no longer works.",
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

module.exports = {
  getTenants,
  getTenantById,
  createTenant,
  updateTenant,
  deleteTenant,
  generatePasskey,
  resendWelcomeEmail,
  restoreTenant,
};
