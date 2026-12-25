const { getTenantModels } = require("../models/tenantModels");
const { getWooCustomers } = require("../services/wooService");

// Roles that may list or export the whole customer base. Editors only get
// small paginated searches, which the POS and document forms use.
// PDPA s.7 (minimisation) and s.10 (access control)
const BULK_ACCESS_ROLES = ["admin", "manager"];
const EDITOR_MAX_PAGE_SIZE = 50;

// Fields a customer update may change
const UPDATABLE_FIELDS = [
  "salutation",
  "email",
  "firstName",
  "lastName",
  "taxNumber",
  "billing",
  "shipping",
];

// @desc    Get all customers (with optional server-side search and pagination)
// @route   GET /api/customers
// @access  Private
const getCustomers = async (req, res) => {
  try {
    const { Customer } = getTenantModels(req.dbConnection);
    const {
      search,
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

    // Build filter object
    const filter = {};

    // Search in name, email, phone, company, address
    if (search && search.trim()) {
      const safeSearch = search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const searchRegex = { $regex: safeSearch, $options: "i" };
      filter.$or = [
        { firstName: searchRegex },
        { lastName: searchRegex },
        { email: searchRegex },
        { "billing.phone": searchRegex },
        { "billing.company": searchRegex },
        { "billing.city": searchRegex },
        { "shipping.phone": searchRegex },
        { "shipping.company": searchRegex },
      ];
    }

    const canBulkAccess = BULK_ACCESS_ROLES.includes(req.user?.role);

    if (!isPaginated) {
      if (!canBulkAccess) {
        return res.status(403).json({
          message: "Only admins and managers can list or export all customers",
          code: "FORBIDDEN",
        });
      }

      const customers = await Customer.find(filter).sort({ createdAt: -1 });

      // Record full-list reads (exports) in the activity log
      try {
        const { ActivityLog } = getTenantModels(req.dbConnection);
        await ActivityLog.create({
          user: req.user?._id,
          action: "Export customers",
          collectionName: "customers",
          method: req.method,
          url: req.originalUrl,
          changes: { count: customers.length, search: search || undefined },
        });
      } catch (logError) {
        console.error("Failed to log customer export:", logError);
      }

      return res.json(customers);
    }

    const currentPage = Math.max(1, Number(page || pageNumber) || 1);
    const requestedPerPage = Math.max(1, Number(limit || pageSize) || 15);
    const perPage = canBulkAccess
      ? requestedPerPage
      : Math.min(requestedPerPage, EDITOR_MAX_PAGE_SIZE);

    const total = await Customer.countDocuments(filter);
    const customers = await Customer.find(filter)
      .sort({ createdAt: -1 })
      .limit(perPage)
      .skip((currentPage - 1) * perPage);

    res.json({
      data: customers,
      total,
      page: currentPage,
      pages: Math.ceil(total / perPage),
      limit: perPage,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get single customer
// @route   GET /api/customers/:id
// @access  Private
const getCustomerById = async (req, res) => {
  try {
    const { Customer } = getTenantModels(req.dbConnection);
    const customer = await Customer.findById(req.params.id);

    if (!customer) {
      return res.status(404).json({ message: "Customer not found" });
    }

    res.json(customer);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Create new customer
// @route   POST /api/customers
// @access  Private
const createCustomer = async (req, res) => {
  try {
    const { Customer } = getTenantModels(req.dbConnection);
    const {
      salutation,
      email,
      firstName,
      lastName,
      taxNumber,
      billing,
      shipping,
    } = req.body;

    // Validation: Either firstName or billing.company must be present
    if (!firstName && (!billing || !billing.company)) {
      return res.status(400).json({
        message: "Either First Name or Company Name is required",
      });
    }

    // Check if customer with email already exists (only if email is provided)
    if (email) {
      const customerExists = await Customer.findOne({ email });

      if (customerExists) {
        return res
          .status(400)
          .json({ message: "Customer with this email already exists" });
      }
    }

    const customer = await Customer.create({
      salutation,
      email,
      firstName,
      lastName,
      taxNumber,
      billing,
      shipping,
    });

    res.status(201).json(customer);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Update customer
// @route   PUT /api/customers/:id
// @access  Private
const updateCustomer = async (req, res) => {
  try {
    const { Customer } = getTenantModels(req.dbConnection);
    const customer = await Customer.findById(req.params.id);

    if (!customer) {
      return res.status(404).json({ message: "Customer not found" });
    }

    const { firstName, lastName, billing } = req.body;

    // Validation: Either firstName or billing.company must be present
    // We check both the update data and the existing customer data
    const finalFirstName =
      firstName !== undefined ? firstName : customer.firstName;
    const finalLastName = lastName !== undefined ? lastName : customer.lastName;
    const finalCompany =
      billing?.company !== undefined
        ? billing.company
        : customer.billing?.company;

    if (!finalFirstName && !finalCompany) {
      return res.status(400).json({
        message: "Either First Name or Company Name is required",
      });
    }

    const update = {};
    for (const field of UPDATABLE_FIELDS) {
      if (req.body[field] !== undefined) update[field] = req.body[field];
    }

    const updatedCustomer = await Customer.findByIdAndUpdate(
      req.params.id,
      { $set: update },
      { new: true, runValidators: true },
    );

    res.json(updatedCustomer);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Remove copies of a customer's data that older audit records hold
const scrubCustomerAuditLogs = async (ActivityLog, customerId) => {
  await ActivityLog.updateMany(
    { collectionName: "Customer", documentId: customerId },
    { $set: { changes: { _note: "Personal data removed on request" } } },
  );
};

// @desc    Delete customer
// @route   DELETE /api/customers/:id
// @access  Private/Admin
const deleteCustomer = async (req, res) => {
  try {
    const { Customer } = getTenantModels(req.dbConnection);
    const customer = await Customer.findById(req.params.id);

    if (!customer) {
      return res.status(404).json({ message: "Customer not found" });
    }

    await Customer.findByIdAndDelete(req.params.id);
    const { ActivityLog } = getTenantModels(req.dbConnection);
    await scrubCustomerAuditLogs(ActivityLog, customer._id);
    res.json({ message: "Customer deleted successfully" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Export everything stored about a customer (access request)
// @route   GET /api/customers/:id/export
// @access  Private/Admin, Manager
// PDPA s.13 (right of access, once Part II starts)
const exportCustomerData = async (req, res) => {
  try {
    const { Customer, Order, Invoice, Payment, Quotation, Delivery, ActivityLog } =
      getTenantModels(req.dbConnection);

    const customer = await Customer.findById(req.params.id).lean();
    if (!customer) {
      return res.status(404).json({ message: "Customer not found" });
    }

    const [orders, invoices, payments, quotations] = await Promise.all([
      Order.find({ customer: customer._id }).lean(),
      Invoice.find({ customer: customer._id }).lean(),
      Payment.find({ customer: customer._id }).lean(),
      Quotation.find({ customer: customer._id }).lean(),
    ]);
    // Deliveries are linked through the customer's invoices
    const deliveries = await Delivery.find({
      invoice: { $in: invoices.map((inv) => inv._id) },
    }).lean();

    try {
      await ActivityLog.create({
        user: req.user?._id,
        action: "Export customer data",
        collectionName: "customers",
        documentId: customer._id,
        method: req.method,
        url: req.originalUrl,
      });
    } catch (logError) {
      console.error("Failed to log customer data export:", logError);
    }

    const filename = `customer-data-${customer._id}.json`;
    res.set("Content-Disposition", `attachment; filename="${filename}"`);
    res.json({
      exportedAt: new Date().toISOString(),
      customer,
      orders,
      invoices,
      payments,
      quotations,
      deliveries,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Erase a customer's personal data but keep their sales records
// @route   POST /api/customers/:id/anonymise
// @access  Private/Admin
// PDPA s.16 (erasure) and s.9 (storage limitation). Invoices, orders and
// payments keep the details printed on them, because tax law requires
// those records to be kept.
const anonymiseCustomer = async (req, res) => {
  try {
    const { Customer, ActivityLog } = getTenantModels(req.dbConnection);
    const customer = await Customer.findById(req.params.id);

    if (!customer) {
      return res.status(404).json({ message: "Customer not found" });
    }

    if (customer.anonymisedAt) {
      return res.status(400).json({ message: "Customer is already anonymised" });
    }

    const emptyAddress = {
      first_name: "",
      last_name: "",
      company: "",
      address_1: "",
      address_2: "",
      city: "",
      state: "",
      postcode: "",
      country: "",
    };

    const updated = await Customer.findByIdAndUpdate(
      customer._id,
      {
        $set: {
          firstName: "Anonymised",
          lastName: "customer",
          billing: { ...emptyAddress, email: "", phone: "" },
          shipping: emptyAddress,
          anonymisedAt: new Date(),
        },
        $unset: {
          email: 1,
          salutation: 1,
          taxNumber: 1,
          username: 1,
          role: 1,
          avatar_url: 1,
          wooId: 1,
        },
      },
      { new: true },
    );

    await scrubCustomerAuditLogs(ActivityLog, customer._id);

    res.json({
      message:
        "Customer anonymised. Invoices, orders and payments keep their printed details for tax records.",
      customer: updated,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Sync customers from WooCommerce
// @route   POST /api/customers/sync
// @access  Private/Admin
const syncCustomers = async (req, res) => {
  try {
    const { Customer, Settings } = getTenantModels(req.dbConnection);

    // Check feature toggle
    const settings = await Settings.findOne();
    if (
      settings &&
      settings.modules &&
      settings.modules.woocommerce === false
    ) {
      return res.status(403).json({ message: "WooCommerce sync disabled" });
    }

    const wooCustomers = await getWooCustomers(settings, 1, 100);

    const syncedCustomers = [];

    for (const c of wooCustomers) {
      // Only what invoicing and delivery need. The store username, role and
      // avatar are not copied (PDPA s.7, minimisation).
      const customerData = {
        wooId: c.id,
        email: c.email,
        firstName: c.first_name,
        lastName: c.last_name,
        billing: c.billing,
        shipping: c.shipping,
      };

      const customer = await Customer.findOneAndUpdate(
        { wooId: c.id },
        {
          $set: customerData,
          // Clear values copied by older versions of the sync
          $unset: { role: 1, username: 1, avatar_url: 1 },
        },
        { new: true, upsert: true },
      );
      syncedCustomers.push(customer);
    }

    res.json({
      message: `Synced ${syncedCustomers.length} customers`,
      customers: syncedCustomers,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get full customer summary (orders, invoices, payments, products)
// @route   GET /api/customers/:id/summary
// @access  Private
const getCustomerSummary = async (req, res) => {
  try {
    const { Customer, Order, Invoice, Payment, Quotation } = getTenantModels(
      req.dbConnection,
    );

    const customer = await Customer.findById(req.params.id);
    if (!customer) {
      return res.status(404).json({ message: "Customer not found" });
    }

    const [orders, invoices, payments, quotations] = await Promise.all([
      Order.find({ customer: req.params.id }).sort({ dateCreated: -1 }),
      Invoice.find({ customer: req.params.id, status: { $ne: "deleted" } })
        .populate("payments")
        .sort({ createdAt: -1 }),
      Payment.find({
        customer: req.params.id,
        status: { $ne: "deleted" },
      }).sort({ date: -1 }),
      Quotation.find({ customer: req.params.id }).sort({ createdAt: -1 }),
    ]);

    // Aggregate products bought from orders + invoices
    const productMap = {};
    orders.forEach((order) => {
      (order.items || []).forEach((item) => {
        const key = item.name || item.sku || "Unknown";
        if (!productMap[key]) {
          productMap[key] = {
            name: key,
            sku: item.sku || "",
            quantity: 0,
            total: 0,
          };
        }
        productMap[key].quantity += item.quantity || 0;
        productMap[key].total += item.total || 0;
      });
    });
    invoices.forEach((invoice) => {
      (invoice.items || []).forEach((item) => {
        const key = item.name || "Unknown";
        if (!productMap[key]) {
          productMap[key] = {
            name: key,
            sku: item.sku || "",
            quantity: 0,
            total: 0,
          };
        }
        productMap[key].quantity += item.quantity || 0;
        productMap[key].total += item.total || 0;
      });
    });
    const productsBought = Object.values(productMap).sort(
      (a, b) => b.total - a.total,
    );

    // Payment channel breakdown
    const paymentChannels = {};
    payments.forEach((p) => {
      if (!paymentChannels[p.method]) paymentChannels[p.method] = 0;
      paymentChannels[p.method] += p.amount || 0;
    });

    const totalOrderValue = orders.reduce((s, o) => s + (o.total || 0), 0);
    const totalInvoiceValue = invoices.reduce((s, i) => s + (i.total || 0), 0);
    const totalPaid = payments.reduce((s, p) => s + (p.amount || 0), 0);
    const totalBalanceDue = invoices.reduce(
      (s, i) => s + (i.balanceDue || 0),
      0,
    );

    res.json({
      customer,
      orders,
      invoices,
      payments,
      quotations,
      productsBought,
      paymentChannels,
      stats: {
        totalOrders: orders.length,
        totalOrderValue,
        totalInvoices: invoices.length,
        totalInvoiceValue,
        totalQuotations: quotations.length,
        totalPayments: payments.length,
        totalPaid,
        totalBalanceDue,
      },
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

module.exports = {
  getCustomers,
  getCustomerById,
  createCustomer,
  updateCustomer,
  deleteCustomer,
  syncCustomers,
  getCustomerSummary,
  anonymiseCustomer,
  exportCustomerData,
};
